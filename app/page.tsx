"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Mode = "login" | "signup" | "reset" | "new-password";
type Category = { id: string; name: string; slug: string };
type ListingImage = { id: string; listing_id: string; storage_path: string; sort_order: number };
type Listing = {
  id: string;
  owner_id: string;
  category_id: string;
  title: string;
  description: string | null;
  price: number | null;
  currency: string;
  city: string | null;
  listing_type: "sale" | "exchange" | "free";
  status: "draft" | "pending" | "published" | "rejected" | "archived" | "sold";
  rejection_reason: string | null;
  created_at: string;
  images: string[];
};

const BUCKET = "listing-images";

export default function Home() {
  const [mode, setMode] = useState<Mode>("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loadingListings, setLoadingListings] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [city, setCity] = useState("");
  const [price, setPrice] = useState("");
  const [listingType, setListingType] = useState<"sale" | "exchange" | "free">("sale");
  const [categoryId, setCategoryId] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [createMessage, setCreateMessage] = useState("");

  const supabase = useMemo(() => createClient(), []);

  const loadMarketplace = useCallback(async () => {
    setLoadingListings(true);
    const [categoryResult, listingResult] = await Promise.all([
      supabase.from("categories").select("id,name,slug").eq("is_active", true).order("sort_order"),
      userId
        ? supabase.from("listings").select("id,owner_id,category_id,title,description,price,currency,city,listing_type,status,rejection_reason,created_at").or(`status.eq.published,owner_id.eq.${userId}`).order("created_at", { ascending: false }).limit(80)
        : supabase.from("listings").select("id,owner_id,category_id,title,description,price,currency,city,listing_type,status,created_at").eq("status", "published").order("created_at", { ascending: false }).limit(80)
    ]);
    if (!categoryResult.error) setCategories((categoryResult.data ?? []) as Category[]);
    if (listingResult.error) {
      setMessage("Не удалось загрузить объявления: " + listingResult.error.message);
      setListings([]);
      setLoadingListings(false);
      return;
    }
    const rows = listingResult.data ?? [];
    const ids = rows.map((row) => row.id);
    let imageRows: ListingImage[] = [];
    if (ids.length) {
      const { data } = await supabase.from("listing_images").select("id,listing_id,storage_path,sort_order").in("listing_id", ids).order("sort_order");
      imageRows = (data ?? []) as ListingImage[];
    }
    const next = rows.map((row) => ({
      ...row,
      images: imageRows.filter((img) => img.listing_id === row.id)
        .map((img) => supabase.storage.from(BUCKET).getPublicUrl(img.storage_path).data.publicUrl)
    })) as Listing[];
    setListings(next);
    setLoadingListings(false);
  }, [supabase, userId]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mode") === "new-password") setMode("new-password");
    if (new URLSearchParams(window.location.search).get("authError") === "1") setMessage("Ссылка недействительна или устарела. Запросите новую.");
    supabase.auth.getUser().then(({ data }) => {
      setUserEmail(data.user?.email ?? null);
      setUserId(data.user?.id ?? null);
      setIsAdmin(data.user?.app_metadata?.role === "admin");
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email ?? null);
      setUserId(session?.user?.id ?? null);
      setIsAdmin(session?.user?.app_metadata?.role === "admin");
    });
    return () => listener.subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => { void loadMarketplace(); }, [loadMarketplace]);

  useEffect(() => {
    if (!userId) { setFavoriteIds([]); return; }
    supabase.from("favorites").select("listing_id").eq("user_id", userId).then(({ data }) => setFavoriteIds((data ?? []).map((row) => row.listing_id)));
  }, [supabase, userId]);

  useEffect(() => {
    if (userId && new URLSearchParams(window.location.search).get("create") === "1") setShowCreate(true);
  }, [userId]);

  async function toggleFavorite(listingId: string) {
    if (!userId) { setMode("login"); setMessage("Войдите, чтобы добавлять объявления в избранное."); return; }
    if (favoriteIds.includes(listingId)) {
      const { error } = await supabase.from("favorites").delete().eq("listing_id", listingId).eq("user_id", userId);
      if (!error) setFavoriteIds((current) => current.filter((id) => id !== listingId));
      else setMessage(error.message);
    } else {
      const { error } = await supabase.from("favorites").insert({ user_id: userId, listing_id: listingId });
      if (!error) setFavoriteIds((current) => [...current, listingId]);
      else setMessage(error.message);
    }
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "new-password") {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        await supabase.auth.signOut();
        setUserEmail(null);
        setUserId(null);
        setMode("login");
        setPassword("");
        setMessage("Пароль успешно изменён. Теперь войдите с новым паролем.");
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: displayName.trim() || "Пользователь" }, emailRedirectTo: `${window.location.origin}/auth/callback` }
        });
        if (error) throw error;
        if (data.session) setMessage("Аккаунт создан. Вы вошли в MARKET.");
        else setMessage("Почти готово! Откройте письмо от Supabase и подтвердите адрес электронной почты.");
      } else if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        setMessage("Вход выполнен.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/?mode=new-password")}`
        });
        if (error) throw error;
        setMessage("Если адрес зарегистрирован, на него придёт письмо для восстановления пароля.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось выполнить запрос.");
    } finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true);
    const { error } = await supabase.auth.signOut();
    setMessage(error ? error.message : "Вы вышли из аккаунта.");
    setBusy(false);
  }

  function choosePhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    const valid = files.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= 5 * 1024 * 1024);
    setPhotos(valid.slice(0, 5));
    if (files.length !== valid.length || valid.length > 5) setCreateMessage("Можно добавить до 5 фото JPEG, PNG или WebP размером до 5 МБ каждое.");
    else setCreateMessage("");
  }

  async function createListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) { setCreateMessage("Сначала войдите в аккаунт."); return; }
    if (!categoryId) { setCreateMessage("Выберите категорию."); return; }
    if (title.trim().length < 5) { setCreateMessage("Название должно содержать не менее 5 символов."); return; }
    if (title.trim().length > 120) { setCreateMessage("Название должно быть не длиннее 120 символов."); return; }
    if (listingType === "sale" && (!price || !Number.isFinite(Number(price)) || Number(price) < 0)) { setCreateMessage("Укажите корректную цену."); return; }
    setBusy(true);
    setCreateMessage("");
    try {
      const { data: created, error } = await supabase.from("listings").insert({
        owner_id: userId,
        category_id: categoryId,
        title: title.trim(),
        description: description.trim(),
        price: listingType === "sale" ? Number(price) : null,
        currency: "RUB",
        city: city.trim() || "Не указан",
        listing_type: listingType,
        status: "pending"
      }).select("id").single();
      if (error) throw error;

      const imageRecords: { listing_id: string; storage_path: string; sort_order: number }[] = [];
      for (const [index, file] of photos.entries()) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${userId}/${created.id}/${Date.now()}-${index}-${safeName}`;
        const { data: uploaded, error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        imageRecords.push({ listing_id: created.id, storage_path: uploaded.path, sort_order: index });
      }
      if (imageRecords.length) {
        const { error: imageError } = await supabase.from("listing_images").insert(imageRecords);
        if (imageError) throw imageError;
      }
      setCreateMessage("Объявление отправлено на проверку. После одобрения оно появится в общем каталоге.");
      setTitle(""); setDescription(""); setCity(""); setPrice(""); setPhotos([]);
      setListingType("sale"); setShowCreate(false);
      await loadMarketplace();
    } catch (error) {
      console.error("MARKET create listing failed:", error);
      if (error && typeof error === "object" && "message" in error) {
        const err = error as { message?: string; details?: string; hint?: string; code?: string };
        setCreateMessage([err.message, err.details, err.hint, err.code ? `Код: ${err.code}` : ""].filter(Boolean).join(" · "));
      } else {
        setCreateMessage(error instanceof Error ? error.message : "Не удалось создать объявление. Попробуйте ещё раз.");
      }
    } finally { setBusy(false); }
  }

  const filteredListings = useMemo(() => listings.filter((item) => {
    const categoryMatch = categoryFilter === "all" || item.category_id === categoryFilter;
    const typeMatch = typeFilter === "all" || item.listing_type === typeFilter;
    const q = search.trim().toLocaleLowerCase("ru");
    const textMatch = !q || [item.title, item.description ?? "", item.city ?? ""].join(" ").toLocaleLowerCase("ru").includes(q);
    return categoryMatch && typeMatch && textMatch;
  }), [listings, categoryFilter, typeFilter, search]);

  const categoryName = (id: string) => categories.find((category) => category.id === id)?.name ?? "Другое";

  return (
    <main className="market-shell">
      <header className="market-header">
        <a className="brand" href="/">MARKET<span>.</span></a>
        <div className="header-actions">
          {userEmail ? <><span className="user-email">{userEmail}</span><a className="quiet-button admin-link" href="/account">Кабинет</a>{isAdmin && <a className="quiet-button admin-link" href="/admin">Модерация</a>}<button className="quiet-button" onClick={logout} disabled={busy}>Выйти</button></> :
            <button className="quiet-button" onClick={() => {setMode("login");setMessage("");}}>Войти</button>}
          <button className="primary small-primary" onClick={() => { if (!userId) { setMode("login"); setMessage("Войдите, чтобы разместить объявление."); } else { setShowCreate(true); setCreateMessage(""); } }}>＋ Разместить</button>
        </div>
      </header>

      <section className="market-hero">
        <div className="hero-copy">
          <div className="eyebrow">ПРОСТО. БЕСПЛАТНО. ПО-ДЕЛУ.</div>
          <h1>Покупай, продавай<br/><em>и обменивайся.</em></h1>
          <p>Находи нужное рядом. Размещай объявления бесплатно.</p>
        </div>
        <div className="hero-mark"><span>М</span><small>ТВОЙ MARKET</small></div>
      </section>

      <section className="search-panel">
        <div className="search-field"><span>⌕</span><input aria-label="Поиск объявлений" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Что ищем? Например, велосипед или телефон"/></div>
        <select aria-label="Категория" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="all">Все категории</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
        <button className="search-button" onClick={() => void loadMarketplace()}>Найти</button>
      </section>

      <div className="catalog-heading">
        <div><h2>Объявления</h2><p>Свежие предложения пользователей MARKET</p></div>
        <div className="type-filters">
          {[["all","Все"],["sale","Продажа"],["exchange","Обмен"],["free","Бесплатно"]].map(([value,label]) =>
            <button key={value} className={typeFilter === value ? "filter-chip selected" : "filter-chip"} onClick={() => setTypeFilter(value)}>{label}</button>
          )}
        </div>
      </div>

      {message && <p className="global-message" role="status">{message}</p>}
      {loadingListings ? <div className="empty-state">Загружаем объявления…</div> :
        filteredListings.length ? <section className="listing-grid">
          {filteredListings.map((item) => (
            <article className="listing-card" key={item.id}>
              <div className="listing-photo">
                {item.images[0] ? <img src={item.images[0]} alt={item.title}/> : <div className="photo-placeholder"><span>MARKET</span></div>}
                {item.status !== "published" && <span className="status-label">{item.status === "pending" ? "На проверке" : item.status === "rejected" ? "Отклонено" : "Черновик"}</span>}
              </div>
              <div className="listing-info">
                <div className="listing-category">{categoryName(item.category_id)} · {item.city || "Город не указан"}</div>
                <h3>{item.title}</h3>
                <p className="listing-description">{item.description || "Описание не добавлено"}</p>
                {item.status === "rejected" && item.rejection_reason && <p className="rejection-note">Причина отказа: {item.rejection_reason}</p>}
                <div className="listing-bottom">
                  <strong>{item.listing_type === "free" ? "Бесплатно" : item.listing_type === "exchange" ? "Обмен" : `${Number(item.price ?? 0).toLocaleString("ru-RU")} ₽`}</strong>
                  <span>{new Date(item.created_at).toLocaleDateString("ru-RU")}</span>
                </div>
              </div>
            </article>
          ))}
        </section> : <div className="empty-state"><div className="empty-icon">⌕</div><h3>Пока нет подходящих объявлений</h3><p>Попробуйте изменить поиск или станьте первым, кто разместит предложение.</p>{userId && <button className="primary" onClick={() => setShowCreate(true)}>Разместить объявление</button>}</div>
      }

      <footer className="market-footer">© 2026 MARKET · Бесплатная площадка объявлений</footer>

      {showCreate && <div className="modal-backdrop" onClick={(e) => {if (e.target === e.currentTarget) setShowCreate(false);}}>
        <section className="create-modal">
          <div className="modal-head"><div><div className="eyebrow">НОВОЕ ПРЕДЛОЖЕНИЕ</div><h2>Разместить объявление</h2></div><button className="close-button" onClick={() => setShowCreate(false)} aria-label="Закрыть">×</button></div>
          <form onSubmit={createListing}>
            <label>Тип объявления<select value={listingType} onChange={(e) => setListingType(e.target.value as "sale" | "exchange" | "free")}><option value="sale">Продажа</option><option value="exchange">Обмен</option><option value="free">Отдам бесплатно</option></select></label>
            <label>Название<input required minLength={5} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Например, Велосипед Stels"/></label>
            <label>Категория<select required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">Выберите категорию</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            {listingType === "sale" && <label>Цена, ₽<input type="number" min="0" step="1" required value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0"/></label>}
            <label>Город<input maxLength={100} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Например, Челябинск"/></label>
            <label>Описание<textarea rows={4} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Расскажите подробнее о товаре"/></label>
            <label>Фотографии <span className="label-hint">до 5 фото, максимум 5 МБ каждое</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={choosePhotos}/></label>
            {photos.length > 0 && <p className="photo-count">Выбрано фотографий: {photos.length}</p>}
            {createMessage && <p className="feedback" role="status">{createMessage}</p>}
            <button className="primary" disabled={busy}>{busy ? "Публикуем…" : "Отправить на проверку"}</button>
            <p className="form-footnote">Объявление появится в общем каталоге после проверки модератором.</p>
          </form>
        </section>
      </div>}

      {!userEmail && <div className="auth-drawer">
        <button className="auth-drawer-toggle" onClick={() => {setMode(mode === "login" ? "signup" : "login");setMessage("");}}>{mode === "login" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти"}</button>
        <div className="auth-drawer-content">
          <h3>{mode === "signup" ? "Создать аккаунт" : mode === "login" ? "Вход в MARKET" : mode === "reset" ? "Восстановить пароль" : "Новый пароль"}</h3>
          <form onSubmit={submitAuth}>
            {mode === "signup" && <label>Ваше имя<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Как к вам обращаться"/></label>}
            {mode !== "new-password" && <label>Электронная почта<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com"/></label>}
            {mode !== "reset" && <label>Пароль<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Не менее 6 символов"/></label>}
            {mode === "login" && <button type="button" className="text-button" onClick={() => setMode("reset")}>Забыли пароль?</button>}
            <button className="primary" disabled={busy}>{busy ? "Подождите…" : mode === "signup" ? "Создать аккаунт" : mode === "login" ? "Войти" : mode === "new-password" ? "Сохранить пароль" : "Отправить ссылку"}</button>
          </form>
          {message && <p className="feedback">{message}</p>}
        </div>
      </div>}
    </main>
  );
}
