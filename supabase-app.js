/* CONNECT-SOCIAL: Supabase auth, age-group discovery, friend requests and private chats. */
(async function(){
  const cfg=window.CONNECT_SUPABASE_CONFIG||{};
  const status=document.getElementById("backendStatus");
  const authBox=document.getElementById("backendAuth");
  const appBox=document.getElementById("backendApp");
  const loginForm=document.getElementById("backendLogin");
  const signupForm=document.getElementById("backendSignup");
  const el=id=>document.getElementById(id);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const ageLabels={"under-13":"До 13 лет","13-15":"13–15 лет","16-17":"16–17 лет"};
  const reportReasons=["spam","harassment","inappropriate_content","impersonation","other"];
  const reportLabels={spam:"Спам",harassment:"Травля",inappropriate_content:"Неподходящий контент",impersonation:"Выдаёт себя за другого",other:"Другое"};
  const msg=t=>{status.textContent=t;status.classList.remove("hidden")};
  if(!window.supabase||!cfg.url||!cfg.publishableKey){
    msg("Не удалось запустить Supabase. Проверь подключение библиотеки и supabase-config.js.");
    authBox.classList.remove("hidden");return;
  }
  const client=window.supabase.createClient(cfg.url,cfg.publishableKey);
  let me=null,profile=null,currentChat=null,chatChannel=null;
  authBox.classList.remove("hidden");appBox.classList.add("hidden");

  async function loadProfile(){
    const {data,error}=await client.from("profiles").select("id,nickname,age_group,bio,created_at").eq("id",me.id).single();
    if(error){msg("Профиль не загрузился: "+error.message);return}
    profile=data;
    authBox.classList.add("hidden");appBox.classList.remove("hidden");
    el("backendMe").textContent=profile.nickname+" · "+(ageLabels[profile.age_group]||"возрастная группа");
    msg("Подключено. Ты вошёл в CONNECT.");
    await Promise.all([loadPeople(),loadRequests(),loadChats()]);
  }
  async function loadPeople(){
    const {data,error}=await client.from("profiles").select("id,nickname,bio,age_group").eq("age_group",profile.age_group).neq("id",me.id).order("created_at",{ascending:false}).limit(60);
    if(error){el("backendPeople").innerHTML='<div class="empty">'+esc(error.message)+'</div>';return}
    const {data:blocks}=await client.from("blocks").select("blocker_id,blocked_id").or("blocker_id.eq."+me.id+",blocked_id.eq."+me.id);
    const hiddenIds=new Set((blocks||[]).flatMap(x=>[x.blocker_id,x.blocked_id]));
    const visible=(data||[]).filter(p=>!hiddenIds.has(p.id));
    el("backendPeople").innerHTML=visible.map(p=>'<article class="card"><div class="person-pic">👤</div><div class="person-info"><h3>'+esc(p.nickname)+'</h3><p class="sub">'+esc(p.bio||"Пока без описания")+'</p><span class="tag">'+esc(ageLabels[p.age_group]||"Пользователь")+'</span><div class="card-actions"><button class="btn small" data-request="'+p.id+'">Добавить в друзья</button><button class="btn secondary small" data-block="'+p.id+'">Заблокировать</button><button class="btn secondary small" data-report="'+p.id+'">Пожаловаться</button></div></div></article>').join("")||'<div class="empty">В твоей возрастной группе пока нет других пользователей.</div>';
  }
  async function loadRequests(){
    const {data,error}=await client.from("friend_requests").select("id,sender_id,recipient_id,status,created_at").or("sender_id.eq."+me.id+",recipient_id.eq."+me.id).order("created_at",{ascending:false});
    if(error){el("backendRequests").textContent=error.message;return}
    const ids=[...new Set((data||[]).map(x=>x.sender_id===me.id?x.recipient_id:x.sender_id))];
    const names={};
    if(ids.length){const r=await client.from("profiles").select("id,nickname").in("id",ids);(r.data||[]).forEach(p=>names[p.id]=p.nickname)}
    el("backendRequests").innerHTML=(data||[]).map(r=>{
      const incoming=r.recipient_id===me.id,other=incoming?r.sender_id:r.recipient_id;
      let actions="";
      if(incoming&&r.status==="pending")actions='<button class="btn small" data-accept="'+r.id+'">Принять</button><button class="btn secondary small" data-reject="'+r.id+'">Отклонить</button>';
      if(!incoming&&r.status==="pending")actions='<button class="btn secondary small" data-cancel="'+r.id+'">Отменить</button>';
      if(r.status==="accepted")actions='<button class="btn small" data-chat="'+other+'">Открыть чат</button>';
      return '<article class="card"><div class="person-info"><h3>'+esc(names[other]||"Пользователь")+'</h3><p class="sub">'+(incoming?"Входящая":"Исходящая")+" · "+esc(r.status)+'</p><div class="card-actions">'+actions+'</div></div></article>';
    }).join("")||'<div class="empty">Заявок пока нет.</div>';
  }
  async function loadChats(){
    const {data:members,error}=await client.from("conversation_members").select("conversation_id").eq("user_id",me.id);
    if(error){el("backendChats").textContent=error.message;return}
    const ids=(members||[]).map(x=>x.conversation_id);
    if(!ids.length){el("backendChats").innerHTML='<div class="empty">Чатов пока нет. Сначала станьте друзьями.</div>';return}
    const {data:all,error:e}=await client.from("conversation_members").select("conversation_id,user_id").in("conversation_id",ids).neq("user_id",me.id);
    if(e){el("backendChats").textContent=e.message;return}
    const otherIds=[...new Set((all||[]).map(x=>x.user_id))],names={};
    if(otherIds.length){const {data:people}=await client.from("profiles").select("id,nickname").in("id",otherIds);(people||[]).forEach(p=>names[p.id]=p.nickname)}
    el("backendChats").innerHTML=(all||[]).map(x=>'<button class="nav" data-openchat="'+x.conversation_id+'|'+x.user_id+'">▤ '+esc(names[x.user_id]||"Личный чат")+'</button>').join("")||'<div class="empty">Чатов пока нет.</div>';
  }
  async function openChat(cid){
    currentChat=cid;
    if(chatChannel)await client.removeChannel(chatChannel);
    const {data,error}=await client.from("messages").select("id,sender_id,body,created_at").eq("conversation_id",cid).order("created_at",{ascending:true}).limit(100);
    if(error){msg("Чат не открылся: "+error.message);return}
    const render=m=>(data||[]).map(x=>'<div class="feed-post"><b>'+(x.sender_id===me.id?"Ты":"Собеседник")+'</b><p>'+esc(x.body)+'</p><small class="sub">'+new Date(x.created_at).toLocaleString()+'</small></div>').join("");
    el("backendChatTitle").textContent="Личный чат";
    el("backendChatMessages").innerHTML=render(data)||'<p class="sub">Начни разговор. Не отправляй адрес, школу, телефон или другие личные данные.</p>';
    el("backendChat").classList.remove("hidden");
    chatChannel=client.channel("connect-chat-"+cid).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:"conversation_id=eq."+cid},payload=>{
      const m=payload.new;
      if(m.sender_id!==me.id)el("backendChatMessages").insertAdjacentHTML("beforeend",'<div class="feed-post"><b>Собеседник</b><p>'+esc(m.body)+'</p><small class="sub">'+new Date(m.created_at).toLocaleString()+'</small></div>');
    }).subscribe();
  }
  document.addEventListener("click",async e=>{
    const b=e.target.closest("button");if(!b)return;
    try{
      if(b.dataset.request){
        const {error}=await client.from("friend_requests").insert({sender_id:me.id,recipient_id:b.dataset.request});
        if(error)throw error;msg("Заявка отправлена.");await Promise.all([loadRequests(),loadPeople()]);
      }
      if(b.dataset.accept||b.dataset.reject||b.dataset.cancel){
        const id=b.dataset.accept||b.dataset.reject||b.dataset.cancel;
        const next=b.dataset.accept?"accepted":b.dataset.reject?"rejected":"cancelled";
        const {error}=await client.from("friend_requests").update({status:next,updated_at:new Date().toISOString()}).eq("id",id);
        if(error)throw error;msg("Заявка обновлена.");await Promise.all([loadRequests(),loadChats()]);
      }
      if(b.dataset.chat){
        const {data,error}=await client.rpc("create_direct_conversation",{other_user:b.dataset.chat});
        if(error)throw error;await loadChats();await openChat(data);
      }
      if(b.dataset.openchat){const [cid]=b.dataset.openchat.split("|");await openChat(cid)}
      if(b.dataset.block){
        const {error}=await client.from("blocks").insert({blocker_id:me.id,blocked_id:b.dataset.block});
        if(error)throw error;msg("Пользователь заблокирован.");if(currentChat)el("backendChat").classList.add("hidden");await Promise.all([loadPeople(),loadRequests(),loadChats()]);
      }
      if(b.dataset.report){
        const picked=prompt("Причина: 1 — спам, 2 — травля, 3 — неподходящий контент, 4 — выдаёт себя за другого, 5 — другое");
        const reason=reportReasons[Number(picked)-1];if(!reason)return;
        const details=prompt("Дополнительные сведения (не указывай личные данные):")||"";
        const {error}=await client.from("reports").insert({reporter_id:me.id,reported_user_id:b.dataset.report,reason,details:details.trim().slice(0,1000)});
        if(error)throw error;msg("Жалоба отправлена.");
      }
    }catch(err){msg(err.message||"Не удалось выполнить действие.")}
  });
  const recoveryLink=document.createElement("button");
  recoveryLink.type="button";recoveryLink.className="btn secondary small";recoveryLink.textContent="Забыли пароль?";
  recoveryLink.style.marginTop="8px";loginForm.appendChild(recoveryLink);
  const recoveryForm=document.createElement("form");
  recoveryForm.className="form-grid hidden";recoveryForm.innerHTML='<h3>Восстановление пароля</h3><div class="field"><label for="recoveryEmail">Email аккаунта</label><input id="recoveryEmail" type="email" autocomplete="email" required></div><button class="btn" type="submit">Отправить ссылку</button><button class="btn secondary small" type="button" id="cancelRecovery">Назад ко входу</button>';
  loginForm.insertAdjacentElement("afterend",recoveryForm);
  recoveryLink.addEventListener("click",()=>{el("recoveryEmail").value=el("loginEmail").value.trim();loginForm.classList.add("hidden");recoveryForm.classList.remove("hidden");});
  el("cancelRecovery").addEventListener("click",()=>{recoveryForm.classList.add("hidden");loginForm.classList.remove("hidden");});
  recoveryForm.addEventListener("submit",async e=>{
    e.preventDefault();const email=el("recoveryEmail").value.trim();const button=recoveryForm.querySelector('button[type="submit"]');
    button.disabled=true;button.textContent="Отправляем…";
    try{
      const redirectTo=window.location.origin+window.location.pathname;
      const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo});
      if(error)throw error;
      msg("Если аккаунт с таким email существует, Supabase отправит письмо для восстановления. Проверь входящие и папку «Спам».");
    }catch(error){msg(authErrorText(error))}
    finally{button.disabled=false;button.textContent="Отправить ссылку"}
  });
  const passwordForm=document.createElement("form");
  passwordForm.className="form-grid hidden";passwordForm.innerHTML='<h3>Новый пароль</h3><div class="field"><label for="newPassword">Новый пароль (минимум 8 символов)</label><input id="newPassword" type="password" minlength="8" autocomplete="new-password" required></div><button class="btn" type="submit">Сохранить пароль</button>';
  authBox.appendChild(passwordForm);
  passwordForm.addEventListener("submit",async e=>{
    e.preventDefault();const password=el("newPassword").value;if(password.length<8){msg("Пароль должен быть не короче 8 символов.");return}
    const button=passwordForm.querySelector("button");button.disabled=true;button.textContent="Сохраняем…";
    try{const {error}=await client.auth.updateUser({password});if(error)throw error;passwordForm.classList.add("hidden");msg("Пароль обновлён. Теперь можно войти с новым паролем.");await client.auth.signOut();}
    catch(error){msg(authErrorText(error))}
    finally{button.disabled=false;button.textContent="Сохранить пароль"}
  });
  client.auth.onAuthStateChange((event,session)=>{
    if(event==="PASSWORD_RECOVERY"){loginForm.classList.add("hidden");recoveryForm.classList.add("hidden");passwordForm.classList.remove("hidden");msg("Ссылка подтверждена. Установи новый пароль.");}
    if(!session){me=null;profile=null;authBox.classList.remove("hidden");appBox.classList.add("hidden")}
  });
  loginForm.addEventListener("submit",async e=>{
    e.preventDefault();
    const button=loginForm.querySelector('button[type="submit"],button:not([type])');
    if(button?.disabled)return;
    if(button){button.disabled=true;button.textContent="Входим…"}
    try{
      const {data,error}=await client.auth.signInWithPassword({email:el("loginEmail").value.trim(),password:el("loginPassword").value});
      if(error){msg(authErrorText(error));return}
      me=data.user;
      await loadProfile();
    }catch(error){
      msg(authErrorText(error));
    }finally{
      if(button){button.disabled=false;button.textContent="Войти"}
    }
  });
  function authErrorText(error){
    const code=error?.code||error?.name||"";
    const raw=String(error?.message||"");
    if(code==="user_already_exists"||/already registered|already exists/i.test(raw))return "Этот email уже зарегистрирован. Войди в аккаунт или используй восстановление пароля.";
    if(code==="weak_password"||/password.*(weak|short)|weak password/i.test(raw))return "Пароль слишком простой. Используй не менее 8 символов.";
    if(code==="invalid_email"||/invalid email/i.test(raw))return "Проверь адрес электронной почты.";
    if(/rate limit|too many requests/i.test(raw))return "Слишком много попыток. Подожди немного и попробуй снова.";
    if(/network|fetch failed|failed to fetch/i.test(raw))return "Не удалось связаться с сервером. Проверь интернет и попробуй снова.";
    if(/email.*(confirm|confirmation)|signup.*disabled/i.test(raw))return "Регистрация или подтверждение email сейчас недоступны. Проверь настройки Supabase Auth.";
    return raw||"Не удалось выполнить запрос. Попробуй ещё раз.";
  }
  signupForm.addEventListener("submit",async e=>{
    e.preventDefault();
    const submitButton=signupForm.querySelector('button[type="submit"],button:not([type])');
    if(submitButton?.disabled)return;
    const nickname=el("signupNickname").value.trim(),email=el("signupEmail").value.trim(),password=el("signupPassword").value,age_group=el("signupAgeGroup").value;
    if(nickname.length<2||nickname.length>20){msg("Ник должен содержать 2–20 символов.");return}
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){msg("Введи корректный адрес электронной почты.");return}
    if(password.length<8){msg("Пароль должен быть не короче 8 символов.");return}
    if(!["13-15","16-17"].includes(age_group)){msg("Регистрация доступна только для возрастных групп 13–15 и 16–17 лет. Укажи возраст честно.");return}
    if(submitButton){submitButton.disabled=true;submitButton.textContent="Создание…"}
    msg("Создаём аккаунт…");
    try{
      const {data,error}=await client.auth.signUp({email,password,options:{data:{nickname,age_group}}});
      if(error){msg(authErrorText(error));return}
      if(data?.user&&data.session){
        me=data.user;
        await loadProfile();
      }else{
        msg("Заявка на регистрацию обработана. Проверь почту и подтверди адрес, затем войди в аккаунт. Если письмо не пришло, проверь папку «Спам».");
      }
    }catch(error){
      msg(authErrorText(error));
    }finally{
      if(submitButton){submitButton.disabled=false;submitButton.textContent="Зарегистрироваться"}
    }
  });
  el("backendLogout").addEventListener("click",async()=>{await client.auth.signOut();location.reload()});
  el("backendMessageForm").addEventListener("submit",async e=>{
    e.preventDefault();if(!currentChat)return;
    const body=el("backendMessageText").value.trim();if(!body)return;
    const {error}=await client.from("messages").insert({conversation_id:currentChat,sender_id:me.id,body});
    if(error){msg(error.message);return}
    el("backendMessageText").value="";
    const {data}=await client.from("messages").select("id,sender_id,body,created_at").eq("conversation_id",currentChat).order("created_at",{ascending:true}).limit(100);
    el("backendChatMessages").innerHTML=(data||[]).map(m=>'<div class="feed-post"><b>'+(m.sender_id===me.id?"Ты":"Собеседник")+'</b><p>'+esc(m.body)+'</p></div>').join("");
  });
  const {data:{session},error}=await client.auth.getSession();
  if(error){msg("Ошибка сессии: "+error.message);return}
  if(session){me=session.user;await loadProfile()}else msg("Войди или создай аккаунт CONNECT.");
})();