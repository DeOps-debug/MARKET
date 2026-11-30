"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type PendingListing = {
  id: string;
  owner_id: string;
  category_id: string;
  title: string;
  description: string | null;
  price: number | null;
  currency: string;
  city: string | null;
  listing_type: "sale" | "exchange" | "free";
  created_at: string;
  images: string[];
  category_name: string;
};

const BUCKET = "listing-images";

export default function AdminPage() {
  const supabase = useMemo(() => createClient(), []);
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [email, setEmail] = useState("");
  const [items, setItems] = useState<PendingListing[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const loadPending = useCallback(async () => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = userData.user;
    setEmail(user?.email ?? "");
    const admin = user?.app_metadata?.role === "admin";
    setAuthorized(admin);
    if (userError || !admin) {
      setItems([]);
      setChecking(false);
      return;
    }

    const { data, error } = await supabase
      .from("listings")
      .select("id,owner_id,category_id,title,description,price,currency,city,listing_type,created_at,categories(name)")
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) {
      setNotice("Не удалось загрузить очередь: " + error.message);
      setChecking(false);
      return;
    }

    const rows = data ?? [];
    const ids = rows.map((row) => row.id);
    let imageRows: { listing_id: string; storage_path: string; sort_order: number }[] = [];
    if (ids.length) {
      const { data: images } = await supabase
        .from("listing_images")
        .select("listing_id,storage_path,sort_order")
        .in("listing_id", ids)
        .order("sort_order");
      imageRows = images ?? [];
    }

    setItems(rows.map((row) => {
      const category = Array.isArray(row.categories) ? row.categories[0] : row.categories;
      return {
        ...row,
        category_name: category?.name ?? "Без категории",
        images: imageRows
          .filter((image) => image.listing_id === row.id)
          .map((image) => supabase.storage.from(BUCKET).getPublicUrl(image.storage_path).data.publicUrl)
      };
    }) as PendingListing[]);
    setChecking(false);
  }, [supabase]);

  useEffect(() => { void loadPending(); }, [loadPending]);

  async function moderate(item: PendingListing, action: "approve" | "reject") {
    const reason = (reasons[item.id] ?? "").trim();
    if (action === "reject" && reason.length < 5) {
      setNotice("Для отклонения укажите причину не короче 5 символов.");
      return;
    }
    setBusyId(item.id);
    setNotice("");
    const { data: authData } = await supabase.auth.getUser();
    const update = action === "approve"
      ? { status: "published", published_at: new Date().toISOString(), reviewed_at: new Date().toISOString(), reviewed_by: authData.user?.id, rejection_reason: null }
      : { status: "rejected", published_at: null, reviewed_at: new Date().toISOString(), reviewed_by: authData.user?.id, rejection_reason: reason };

    const { error } = await supabase.from("listings").update(update).eq("id", item.id).eq("status", "pending");
    if (error) {
      setNotice("Не удалось сохранить решение: " + error.message);
    } else {
      setNotice(action === "approve" ? "Объявление опубликовано." : "Объявление отклонено. Причина сохранена.");
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    }
    setBusyId(null);
  }

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <a className="brand" href="/">MARKET<span>.</span></a>
        <a className="admin-back" href="/">← На главную</a>
      </header>
      <section className="admin-intro">
        <div className="eyebrow">ПАНЕЛЬ УПРАВЛЕНИЯ</div>
        <h1>Модерация объявлений</h1>
        <p>{email ? "Администратор: " + email : "Проверка прав доступа…"}</p>
      </section>

      {!checking && !authorized && (
        <section className="admin-state">
          <h2>Доступ закрыт</h2>
          <p>Этот раздел доступен только администратору MARKET. Войдите в назначенный аккаунт.</p>
          <a className="primary admin-button" href="/">Вернуться на главную</a>
        </section>
      )}

      {authorized && (
        <>
          <div className="admin-queue-heading">
            <div><h2>Очередь проверки</h2><p>Объявления показаны в порядке поступления.</p></div>
            <button className="admin-refresh" onClick={() => { setChecking(true); void loadPending(); }}>Обновить</button>
          </div>
          {notice && <p className="global-message">{notice}</p>}
          {checking ? <div className="admin-state">Загружаем очередь…</div> :
            items.length === 0 ? <div className="admin-state"><h2>Очередь пуста</h2><p>Новых объявлений на проверку пока нет.</p></div> :
            <section className="admin-list">
              {items.map((item) => (
                <article className="admin-card" key={item.id}>
                  <div className="admin-photos">
                    {item.images.length ? item.images.map((src, index) => <img key={src} src={src} alt={item.title + " — фото " + (index + 1)} />) : <div className="admin-no-photo">Без фотографий</div>}
                  </div>
                  <div className="admin-card-content">
                    <div className="listing-category">{item.category_name} · {item.city || "Город не указан"} · {new Date(item.created_at).toLocaleString("ru-RU")}</div>
                    <h2>{item.title}</h2>
                    <strong className="admin-price">{item.listing_type === "free" ? "Бесплатно" : item.listing_type === "exchange" ? "Обмен" : Number(item.price ?? 0).toLocaleString("ru-RU") + " ₽"}</strong>
                    <p className="admin-description">{item.description || "Описание не добавлено."}</p>
                    <label className="admin-reason">Причина отказа
                      <textarea rows={2} value={reasons[item.id] ?? ""} onChange={(event) => setReasons((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Заполните только если отклоняете объявление" />
                    </label>
                    <div className="admin-actions">
                      <button className="primary admin-button" disabled={busyId === item.id} onClick={() => void moderate(item, "approve")}>{busyId === item.id ? "Сохраняем…" : "Одобрить и опубликовать"}</button>
                      <button className="admin-reject" disabled={busyId === item.id} onClick={() => void moderate(item, "reject")}>Отклонить</button>
                    </div>
                  </div>
                </article>
              ))}
            </section>
          }
        </>
      )}
    </main>
  );
}
