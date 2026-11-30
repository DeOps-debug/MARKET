"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Mode = "login" | "signup" | "reset" | "new-password";

export default function Home() {
  const [mode, setMode] = useState<Mode>("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mode") === "new-password") setMode("new-password");
    if (new URLSearchParams(window.location.search).get("authError") === "1") setMessage("Ссылка недействительна или устарела. Запросите новую.");
    supabase.auth.getUser().then(({ data }) => setUserEmail(data.user?.email ?? null));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email ?? null);
    });
    return () => listener.subscription.unsubscribe();
  }, [supabase]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "new-password") {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        await supabase.auth.signOut();
        setUserEmail(null);
        setMode("login");
        setPassword("");
        setMessage("Пароль успешно изменён. Теперь войдите с новым паролем.");
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: displayName.trim() || "Пользователь" },
            emailRedirectTo: `${window.location.origin}/auth/callback`
          }
        });
        if (error) throw error;
        if (data.session) {
          setMessage("Аккаунт создан. Вы вошли в MARKET.");
        } else {
          setMessage("Почти готово! Открой письмо от Supabase и подтверди адрес электронной почты.");
        }
      } else if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        setMessage("Вход выполнен.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/?mode=new-password")}`
        });
        if (error) throw error;
        setMessage("Если адрес зарегистрирован, на него придёт письмо со ссылкой для сброса пароля.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось выполнить запрос.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    const { error } = await supabase.auth.signOut();
    setMessage(error ? error.message : "Вы вышли из аккаунта.");
    setBusy(false);
  }

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/">MARKET<span>.</span></a>
        <span className="top-note">Площадка объявлений</span>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">ПРОСТО. БЕСПЛАТНО. ПО-ДЕЛУ.</div>
          <h1>Покупай, продавай<br/><em>и обменивайся.</em></h1>
          <p>MARKET — новая площадка объявлений. Сейчас мы запускаем первую версию.</p>
          <div className="hero-points"><span>✓ Бесплатные объявления</span><span>✓ Прямое общение</span><span>✓ По всей России</span></div>
        </div>
        <section className="auth-card">
          {userEmail && mode !== "new-password" ? (
            <>
              <div className="card-kicker">ВАШ АККАУНТ</div>
              <h2>Вы вошли</h2>
              <p className="muted">{userEmail}</p>
              <p className="notice">Регистрация и авторизация MARKET подключены к Supabase.</p>
              <button className="primary" onClick={logout} disabled={busy}>{busy ? "Подождите…" : "Выйти"}</button>
            </>
          ) : (
            <>
              <div className="card-kicker">MARKET ID</div>
              <h2>{mode === "signup" ? "Создать аккаунт" : mode === "login" ? "С возвращением" : mode === "new-password" ? "Новый пароль" : "Восстановить пароль"}</h2>
              <p className="muted">{mode === "signup" ? "Присоединяйтесь к MARKET — это бесплатно." : mode === "login" ? "Войдите, чтобы писать продавцам и публиковать объявления." : mode === "new-password" ? "Придумайте новый пароль для аккаунта." : "Укажи почту — отправим ссылку для восстановления."}</p>
              {mode !== "new-password" && <div className="tabs">
                <button className={mode === "signup" ? "tab active" : "tab"} onClick={() => {setMode("signup");setMessage("");}}>Регистрация</button>
                <button className={mode === "login" ? "tab active" : "tab"} onClick={() => {setMode("login");setMessage("");}}>Вход</button>
              </div>}
              <form onSubmit={submit}>
                {mode === "signup" && <label>Как к вам обращаться<input value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Ваше имя" maxLength={80}/></label>}
                {mode !== "new-password" && <label>Электронная почта<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label>}
                {mode !== "reset" && <label>{mode === "new-password" ? "Новый пароль" : "Пароль"}<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={6} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Не менее 6 символов"/></label>}
                {mode === "login" && <button type="button" className="text-button" onClick={()=>{setMode("reset");setMessage("");}}>Забыли пароль?</button>}
                <button className="primary" disabled={busy}>{busy ? "Подождите…" : mode === "signup" ? "Создать аккаунт" : mode === "login" ? "Войти" : mode === "new-password" ? "Сохранить новый пароль" : "Отправить ссылку"}</button>
              </form>
              {(mode === "reset" || mode === "new-password") && <button className="text-button back" onClick={()=>{setMode("login");setMessage("");}}>← Вернуться ко входу</button>}
              {message && <p className="feedback" role="status">{message}</p>}
              <p className="terms">Продолжая, вы соглашаетесь с правилами использования MARKET.</p>
            </>
          )}
        </section>
      </section>
      <footer>© 2026 MARKET · Первая версия</footer>
    </main>
  );
}
