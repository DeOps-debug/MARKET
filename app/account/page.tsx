"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Profile = { id: string; display_name: string; avatar_url: string | null; city: string | null };
type Listing = {
  id: string; owner_id: string; category_id: string; title: string; description: string;
  price: number | null; currency: string; city: string; listing_type: "sale"|"exchange"|"free";
  status: "draft"|"pending"|"published"|"rejected"|"archived"|"sold";
  rejection_reason: string | null; created_at: string; images: string[];
};
type Notice = { id: string; title: string; body: string; type: string; is_read: boolean; created_at: string; listing_id: string | null };
type Category = { id: string; name: string };
type Tab = "listings"|"favorites"|"profile"|"notifications";
const BUCKET = "listing-images";

export default function AccountPage() {
  const supabase = useMemo(() => createClient(), []);
  const [userId,setUserId] = useState("");
  const [email,setEmail] = useState("");
  const [tab,setTab] = useState<Tab>("listings");
  const [profile,setProfile] = useState<Profile|null>(null);
  const [name,setName] = useState("");
  const [city,setCity] = useState("");
  const [avatar,setAvatar] = useState<File|null>(null);
  const [categories,setCategories] = useState<Category[]>([]);
  const [myListings,setMyListings] = useState<Listing[]>([]);
  const [favorites,setFavorites] = useState<Listing[]>([]);
  const [notifications,setNotifications] = useState<Notice[]>([]);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [editing,setEditing] = useState<Listing|null>(null);
  const [editTitle,setEditTitle] = useState("");
  const [editDescription,setEditDescription] = useState("");
  const [editCity,setEditCity] = useState("");
  const [editPrice,setEditPrice] = useState("");
  const [editType,setEditType] = useState<"sale"|"exchange"|"free">("sale");
  const [editCategory,setEditCategory] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    const {data: auth} = await supabase.auth.getUser();
    if (!auth.user) { window.location.href = "/"; return; }
    setUserId(auth.user.id); setEmail(auth.user.email ?? "");
    const [p,c,l,f,n] = await Promise.all([
      supabase.from("profiles").select("id,display_name,avatar_url,city").eq("id",auth.user.id).single(),
      supabase.from("categories").select("id,name").eq("is_active",true).order("sort_order"),
      supabase.from("listings").select("id,owner_id,category_id,title,description,price,currency,city,listing_type,status,rejection_reason,created_at").eq("owner_id",auth.user.id).order("created_at",{ascending:false}),
      supabase.from("favorites").select("listing_id").eq("user_id",auth.user.id),
      supabase.from("notifications").select("id,title,body,type,is_read,created_at,listing_id").order("created_at",{ascending:false}).limit(100)
    ]);
    if (p.data) { setProfile(p.data as Profile); setName(p.data.display_name); setCity(p.data.city ?? ""); }
    if (c.data) setCategories(c.data as Category[]);
    const mine = l.data ?? [];
    const favIds = (f.data ?? []).map(x=>x.listing_id);
    const [mineImages,favListings] = await Promise.all([
      mine.length ? supabase.from("listing_images").select("listing_id,storage_path,sort_order").in("listing_id",mine.map(x=>x.id)).order("sort_order") : Promise.resolve({data:[] as {listing_id:string;storage_path:string;sort_order:number}[]}),
      favIds.length ? supabase.from("listings").select("id,owner_id,category_id,title,description,price,currency,city,listing_type,status,rejection_reason,created_at").in("id",favIds).eq("status","published") : Promise.resolve({data:[] as any[]})
    ]);
    const allFav = favListings.data ?? [];
    const favImages = allFav.length ? await supabase.from("listing_images").select("listing_id,storage_path,sort_order").in("listing_id",allFav.map(x=>x.id)).order("sort_order") : {data:[] as any[]};
    const withImages = (rows:any[], imgs:any[]) => rows.map(row=>({...row,images:imgs.filter(img=>img.listing_id===row.id).map(img=>supabase.storage.from(BUCKET).getPublicUrl(img.storage_path).data.publicUrl)})) as Listing[];
    setMyListings(withImages(mine,mineImages.data ?? []));
    setFavorites(withImages(allFav,favImages.data ?? []));
    setNotifications((n.data ?? []) as Notice[]);
    setLoading(false);
  },[supabase]);

  useEffect(()=>{void loadData();},[loadData]);

  async function saveProfile(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(!userId) return;
    setBusy(true); setMessage("");
    try {
      let avatarUrl = profile?.avatar_url ?? null;
      if(avatar) {
        if(!["image/jpeg","image/png","image/webp"].includes(avatar.type) || avatar.size>5*1024*1024) throw new Error("Выберите JPG, PNG или WebP до 5 МБ.");
        const ext = avatar.type==="image/png"?"png":avatar.type==="image/webp"?"webp":"jpg";
        const path = userId + "/profile/avatar." + ext;
        const {error:uploadError} = await supabase.storage.from(BUCKET).upload(path,avatar,{contentType:avatar.type,upsert:true});
        if(uploadError) throw uploadError;
        avatarUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl + "?v=" + Date.now();
      }
      const {error} = await supabase.from("profiles").update({display_name:name.trim()||"Пользователь",city:city.trim()||null,avatar_url:avatarUrl,updated_at:new Date().toISOString()}).eq("id",userId);
      if(error) throw error;
      setMessage("Профиль сохранён."); setAvatar(null); await loadData();
    } catch(e) {setMessage(e instanceof Error?e.message:"Не удалось сохранить профиль.");}
    finally {setBusy(false);}
  }

  function beginEdit(item:Listing) {
    setEditing(item);setEditTitle(item.title);setEditDescription(item.description);setEditCity(item.city);
    setEditPrice(item.price===null?"":String(item.price));setEditType(item.listing_type);setEditCategory(item.category_id);setMessage("");
  }

  async function saveListing(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(!editing) return;
    setBusy(true);setMessage("");
    const {error} = await supabase.rpc("update_my_listing",{p_listing_id:editing.id,p_title:editTitle,p_description:editDescription,p_price:editType==="sale"?Number(editPrice):null,p_city:editCity,p_listing_type:editType,p_category_id:editCategory});
    if(error) setMessage(error.message);
    else {setMessage("Объявление сохранено. Если оно уже было опубликовано, изменения отправлены на повторную проверку.");setEditing(null);await loadData();}
    setBusy(false);
  }

  async function deleteListing(item:Listing) {
    if(!window.confirm("Удалить объявление «"+item.title+"»? Это действие нельзя отменить.")) return;
    setBusy(true);setMessage("");
    const {data:imgs} = await supabase.from("listing_images").select("storage_path").eq("listing_id",item.id);
    if(imgs?.length) {
      const {error:storageError} = await supabase.storage.from(BUCKET).remove(imgs.map(x=>x.storage_path));
      if(storageError) {setMessage("Не удалось удалить фотографии: "+storageError.message);setBusy(false);return;}
    }
    const {error} = await supabase.from("listings").delete().eq("id",item.id);
    if(error) setMessage(error.message);
    else {setMessage("Объявление удалено.");await loadData();}
    setBusy(false);
  }

  async function removeFavorite(item:Listing) {
    const {error} = await supabase.from("favorites").delete().eq("listing_id",item.id).eq("user_id",userId);
    if(error) setMessage(error.message); else {setFavorites(current=>current.filter(x=>x.id!==item.id));}
  }

  async function markRead(item:Notice) {
    if(item.is_read) return;
    const {error} = await supabase.from("notifications").update({is_read:true}).eq("id",item.id);
    if(!error) setNotifications(current=>current.map(x=>x.id===item.id?{...x,is_read:true}:x));
  }
  async function markAllRead() {
    const {error} = await supabase.from("notifications").update({is_read:true}).eq("user_id",userId).eq("is_read",false);
    if(error) setMessage(error.message); else setNotifications(current=>current.map(x=>({...x,is_read:true})));
  }

  const unread = notifications.filter(x=>!x.is_read).length;
  const categoryName = (id:string)=>categories.find(x=>x.id===id)?.name??"Категория";
  const statusText = (s:Listing["status"])=>({draft:"Черновик",pending:"На проверке",published:"Опубликовано",rejected:"Отклонено",archived:"В архиве",sold:"Продано"}[s]);

  return <main className="account-shell">
    <header className="account-header"><a className="brand" href="/">MARKET<span>.</span></a><a href="/" className="account-back">← На главную</a></header>
    <section className="account-welcome"><div className="account-avatar">{profile?.avatar_url?<img src={profile.avatar_url} alt="Аватар"/>:<span>{(name||email||"П").slice(0,1).toUpperCase()}</span>}</div><div><div className="eyebrow">ЛИЧНЫЙ КАБИНЕТ</div><h1>{name||"Пользователь"}</h1><p>{email}</p></div></section>
    <nav className="account-tabs">
      {([["listings","Мои объявления"],["favorites","Избранное"],["profile","Мой профиль"],["notifications","Уведомления"+(unread?" ("+unread+")":"")]] as [Tab,string][]).map(([key,label])=><button key={key} className={tab===key?"account-tab active":"account-tab"} onClick={()=>setTab(key)}>{label}</button>)}
    </nav>
    {message&&<p className="global-message">{message}</p>}
    {loading?<div className="empty-state">Загружаем личный кабинет…</div>:<>
      {tab==="listings"&&<section className="account-section"><div className="account-section-head"><div><h2>Мои объявления</h2><p>Здесь видны все ваши объявления и этапы проверки.</p></div><a className="primary account-new" href="/?create=1">＋ Разместить</a></div>
        {myListings.length===0?<div className="empty-state"><h3>У вас пока нет объявлений</h3><p>Разместите первое предложение на MARKET.</p><a className="primary" href="/?create=1">Разместить объявление</a></div>:
        <div className="account-list">{myListings.map(item=><article className="account-listing" key={item.id}><div className="account-listing-photo">{item.images[0]?<img src={item.images[0]} alt={item.title}/>:<span>MARKET</span>}</div><div className="account-listing-info"><div className="listing-category">{categoryName(item.category_id)} · {item.city}</div><h3>{item.title}</h3><div className="account-listing-meta"><strong>{item.listing_type==="free"?"Бесплатно":item.listing_type==="exchange"?"Обмен":Number(item.price??0).toLocaleString("ru-RU")+" ₽"}</strong><span className={"account-status status-"+item.status}>{statusText(item.status)}</span></div>{item.status==="rejected"&&item.rejection_reason&&<p className="rejection-note">Причина отказа: {item.rejection_reason}</p>}<div className="account-listing-actions"><button onClick={()=>beginEdit(item)}>Редактировать</button><button className="danger-text" disabled={busy} onClick={()=>void deleteListing(item)}>Удалить</button></div></div></article>)}</div>}
      </section>}
      {tab==="favorites"&&<section className="account-section"><h2>Избранное</h2><p>Объявления, которые вы сохранили.</p>{favorites.length===0?<div className="empty-state"><h3>Избранное пока пусто</h3><p>Сохраняйте понравившиеся объявления в каталоге.</p><a className="primary" href="/">Перейти в каталог</a></div>:<div className="account-list">{favorites.map(item=><article className="account-listing" key={item.id}><div className="account-listing-photo">{item.images[0]?<img src={item.images[0]} alt={item.title}/>:<span>MARKET</span>}</div><div className="account-listing-info"><div className="listing-category">{categoryName(item.category_id)} · {item.city}</div><h3>{item.title}</h3><div className="account-listing-meta"><strong>{item.listing_type==="free"?"Бесплатно":item.listing_type==="exchange"?"Обмен":Number(item.price??0).toLocaleString("ru-RU")+" ₽"}</strong><span className="account-status status-published">Опубликовано</span></div><div className="account-listing-actions"><button className="danger-text" onClick={()=>void removeFavorite(item)}>Убрать из избранного</button></div></div></article>)}</div>}</section>}
      {tab==="profile"&&<section className="account-section account-profile"><h2>Настройки профиля</h2><p>Эти данные будут видны другим пользователям.</p><form onSubmit={saveProfile}><label>Имя<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label>Город<input maxLength={100} value={city} onChange={e=>setCity(e.target.value)} placeholder="Ваш город"/></label><label>Фотография профиля<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e:ChangeEvent<HTMLInputElement>)=>setAvatar(e.target.files?.[0]??null)}/></label>{avatar&&<p className="photo-count">Выбрано: {avatar.name}</p>}<button className="primary" disabled={busy}>{busy?"Сохраняем…":"Сохранить профиль"}</button></form><div className="account-email"><span>Электронная почта</span><strong>{email}</strong><small>Для смены почты потребуется отдельное подтверждение.</small></div></section>}
      {tab==="notifications"&&<section className="account-section"><div className="account-section-head"><div><h2>Уведомления</h2><p>Новости о проверке ваших объявлений.</p></div>{unread>0&&<button className="account-outline" onClick={()=>void markAllRead()}>Прочитать все</button>}</div>{notifications.length===0?<div className="empty-state"><h3>Пока нет уведомлений</h3><p>Здесь появится результат проверки объявлений.</p></div>:<div className="notification-list">{notifications.map(item=><button key={item.id} className={item.is_read?"notification-item":"notification-item unread"} onClick={()=>void markRead(item)}><span className="notification-dot"/><span><strong>{item.title}</strong><small>{item.body}</small><time>{new Date(item.created_at).toLocaleString("ru-RU")}</time></span></button>)}</div>}</section>}
    </>}
    {editing&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setEditing(null)}}><section className="create-modal"><div className="modal-head"><div><div className="eyebrow">ИЗМЕНЕНИЕ</div><h2>Редактировать объявление</h2></div><button className="close-button" onClick={()=>setEditing(null)}>×</button></div><form onSubmit={saveListing}><label>Название<input required minLength={5} maxLength={120} value={editTitle} onChange={e=>setEditTitle(e.target.value)}/></label><label>Категория<select required value={editCategory} onChange={e=>setEditCategory(e.target.value)}>{categories.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Тип<select value={editType} onChange={e=>setEditType(e.target.value as "sale"|"exchange"|"free")}><option value="sale">Продажа</option><option value="exchange">Обмен</option><option value="free">Бесплатно</option></select></label>{editType==="sale"&&<label>Цена, ₽<input type="number" min="0" step="1" required value={editPrice} onChange={e=>setEditPrice(e.target.value)}/></label>}<label>Город<input value={editCity} onChange={e=>setEditCity(e.target.value)}/></label><label>Описание<textarea rows={4} maxLength={3000} value={editDescription} onChange={e=>setEditDescription(e.target.value)}/></label><p className="form-footnote">При изменении опубликованного или отклонённого объявления оно будет отправлено на повторную проверку.</p><button className="primary" disabled={busy}>{busy?"Сохраняем…":"Сохранить изменения"}</button></form></section></div>}
  </main>;
}
