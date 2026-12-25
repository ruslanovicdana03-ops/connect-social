/* CONNECT-SOCIAL Supabase client */
(async function(){
  const cfg=window.CONNECT_SUPABASE_CONFIG||{};
  const status=document.getElementById("backendStatus");
  const authBox=document.getElementById("backendAuth");
  const appBox=document.getElementById("backendApp");
  const loginForm=document.getElementById("backendLogin");
  const signupForm=document.getElementById("backendSignup");
  if(!cfg.url||!cfg.anonKey||cfg.url.includes("YOUR-PROJECT")||cfg.anonKey.includes("YOUR_SUPABASE")){
    status.textContent="Supabase ещё не настроен. Добавь Project URL и anon public key в supabase-config.js, затем выполни supabase/schema.sql в SQL Editor.";
    return;
  }
  const client=window.supabase.createClient(cfg.url,cfg.anonKey);
  const el=id=>document.getElementById(id);
  const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const msg=t=>{status.textContent=t};
  let me=null, profile=null, currentChat=null, chatChannel=null;
  const group="13-17";
  authBox.classList.remove("hidden"); appBox.classList.add("hidden");
  async function loadProfile(){
    const {data,error}=await client.from("profiles").select("*").eq("id",me.id).single();
    if(error){msg("Не удалось загрузить профиль: "+error.message);return}
    profile=data; authBox.classList.add("hidden");appBox.classList.remove("hidden");
    el("backendMe").textContent=profile.nickname+" · 13–17";
    await Promise.all([loadPeople(),loadRequests(),loadChats()]);
  }
  async function loadPeople(){
    const {data,error}=await client.from("profiles").select("id,nickname,bio,interest").neq("id",me.id).order("created_at",{ascending:false}).limit(60);
    if(error){el("backendPeople").innerHTML="<p>"+esc(error.message)+"</p>";return}
    el("backendPeople").innerHTML=(data||[]).map(p=>'<article class="card"><div class="person-pic">👤</div><div class="person-info"><h3>'+esc(p.nickname)+'</h3><p class="sub">'+esc(p.bio||"Пока без описания")+'</p><div class="tags"><span class="tag">'+esc(p.interest)+'</span></div><div class="card-actions"><button class="btn small" data-request="'+p.id+'">Добавить</button><button class="btn secondary small" data-block="'+p.id+'">Заблокировать</button><button class="btn secondary small" data-report="'+p.id+'">Пожаловаться</button></div></div></article>').join("")||'<div class="empty">Пока нет других пользователей.</div>';
  }
  async function loadRequests(){
    const {data,error}=await client.from("friend_requests").select("id,sender_id,receiver_id,status,created_at").or("sender_id.eq."+me.id+",receiver_id.eq."+me.id).order("created_at",{ascending:false});
    if(error){el("backendRequests").textContent=error.message;return}
    const ids=[...new Set((data||[]).map(x=>x.sender_id===me.id?x.receiver_id:x.sender_id))];
    let names={};if(ids.length){const r=await client.from("profiles").select("id,nickname").in("id",ids);(r.data||[]).forEach(p=>names[p.id]=p.nickname)}
    el("backendRequests").innerHTML=(data||[]).map(r=>{
      const incoming=r.receiver_id===me.id, other=incoming?r.sender_id:r.receiver_id, name=esc(names[other]||"Пользователь");
      let actions="";
      if(incoming&&r.status==="pending")actions='<button class="btn small" data-accept="'+r.id+'">Принять</button><button class="btn secondary small" data-reject="'+r.id+'">Отклонить</button>';
      if(!incoming&&r.status==="pending")actions='<button class="btn secondary small" data-cancel="'+r.id+'">Отменить</button>';
      if(r.status==="accepted")actions='<button class="btn small" data-chat="'+other+'">Открыть чат</button>';
      return '<article class="card"><div class="person-info"><h3>'+name+'</h3><p class="sub">'+(incoming?"Входящая":"Исходящая")+" · "+esc(r.status)+'</p><div class="card-actions">'+actions+'</div></div></article>';
    }).join("")||'<div class="empty">Заявок пока нет.</div>';
  }
  async function loadChats(){
    const {data:members,error}=await client.from("conversation_members").select("conversation_id").eq("user_id",me.id);
    if(error){el("backendChats").textContent=error.message;return}
    const ids=(members||[]).map(x=>x.conversation_id);
    if(!ids.length){el("backendChats").innerHTML='<div class="empty">Чатов пока нет. Добавь пользователя в друзья и дождись принятия заявки.</div>';return}
    const {data:all,error:e}=await client.from("conversation_members").select("conversation_id,user_id").in("conversation_id",ids).neq("user_id",me.id);
    if(e){el("backendChats").textContent=e.message;return}
    const otherIds=[...new Set((all||[]).map(x=>x.user_id))];
    const {data:people}=await client.from("profiles").select("id,nickname").in("id",otherIds);
    const names={};(people||[]).forEach(p=>names[p.id]=p.nickname);
    el("backendChats").innerHTML=(all||[]).map(x=>'<button class="nav" data-openchat="'+x.conversation_id+'|'+x.user_id+'">▤ '+esc(names[x.user_id]||"Чат")+'</button>').join("");
  }
  async function openChat(cid,uid){
    currentChat=cid;
    if(chatChannel)await client.removeChannel(chatChannel);
    const {data,error}=await client.from("messages").select("id,sender_id,body,created_at").eq("conversation_id",cid).order("created_at",{ascending:true}).limit(100);
    if(error){msg("Не удалось открыть чат: "+error.message);return}
    el("backendChatTitle").textContent="Личный чат";
    el("backendChatMessages").innerHTML=(data||[]).map(m=>'<div class="feed-post"><b>'+(m.sender_id===me.id?"Ты":"Собеседник")+'</b><p>'+esc(m.body)+'</p><small class="sub">'+new Date(m.created_at).toLocaleString()+'</small></div>').join("")||'<p class="sub">Начни разговор уважительно и не отправляй личные данные.</p>';
    el("backendChat").classList.remove("hidden");
    chatChannel=client.channel("chat-"+cid).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:"conversation_id=eq."+cid},payload=>{
      if(payload.new.sender_id!==me.id){
        const box=el("backendChatMessages");
        box.insertAdjacentHTML("beforeend",'<div class="feed-post"><b>Собеседник</b><p>'+esc(payload.new.body)+'</p></div>');
      }
    }).subscribe();
  }
  document.addEventListener("click",async e=>{
    const b=e.target.closest("button");if(!b)return;
    try{
      if(b.dataset.request){const {error}=await client.from("friend_requests").insert({sender_id:me.id,receiver_id:b.dataset.request});if(error)throw error;msg("Заявка отправлена.");await loadRequests()}
      if(b.dataset.accept||b.dataset.reject||b.dataset.cancel){const id=b.dataset.accept||b.dataset.reject||b.dataset.cancel;const status=b.dataset.accept?"accepted":b.dataset.reject?"rejected":"cancelled";const {error}=await client.from("friend_requests").update({status,updated_at:new Date().toISOString()}).eq("id",id);if(error)throw error;msg("Заявка обновлена.");await loadRequests();await loadChats()}
      if(b.dataset.chat){const {data,error}=await client.rpc("start_private_chat",{target_user:b.dataset.chat});if(error)throw error;await loadChats();await openChat(data,b.dataset.chat)}
      if(b.dataset.openchat){const [cid,uid]=b.dataset.openchat.split("|");await openChat(cid,uid)}
      if(b.dataset.block){const {error}=await client.from("blocks").insert({blocker_id:me.id,blocked_id:b.dataset.block});if(error)throw error;msg("Пользователь заблокирован.");await loadPeople();await loadRequests()}
      if(b.dataset.report){const reason=prompt("Кратко опиши причину жалобы (5–500 символов):");if(!reason||reason.trim().length<5)return;const {error}=await client.from("reports").insert({reporter_id:me.id,reported_user_id:b.dataset.report,reason:reason.trim()});if(error)throw error;msg("Жалоба отправлена модерации.")}
    }catch(err){msg(err.message||"Не удалось выполнить действие.")}
  });
  loginForm.addEventListener("submit",async e=>{e.preventDefault();const email=el("loginEmail").value.trim(),password=el("loginPassword").value;const {data,error}=await client.auth.signInWithPassword({email,password});if(error){msg(error.message);return}me=data.user;await loadProfile()});
  signupForm.addEventListener("submit",async e=>{e.preventDefault();const nickname=el("signupNickname").value.trim(),email=el("signupEmail").value.trim(),password=el("signupPassword").value;if(nickname.length<2||nickname.length>20){msg("Ник должен содержать 2–20 символов.");return}if(password.length<8){msg("Пароль должен быть не короче 8 символов.");return}const {data,error}=await client.auth.signUp({email,password,options:{data:{nickname}}});if(error){msg(error.message);return}if(data.session){me=data.user;await loadProfile()}else msg("Проверь почту и подтверди регистрацию. Затем войди.")});
  el("backendLogout").addEventListener("click",async()=>{await client.auth.signOut();location.reload()});
  el("backendMessageForm").addEventListener("submit",async e=>{e.preventDefault();if(!currentChat)return;const body=el("backendMessageText").value.trim();if(!body)return;const {error}=await client.from("messages").insert({conversation_id:currentChat,sender_id:me.id,body});if(error){msg(error.message);return}el("backendMessageText").value="";const {data}=await client.from("messages").select("id,sender_id,body,created_at").eq("conversation_id",currentChat).order("created_at",{ascending:true}).limit(100);el("backendChatMessages").innerHTML=(data||[]).map(m=>'<div class="feed-post"><b>'+(m.sender_id===me.id?"Ты":"Собеседник")+'</b><p>'+esc(m.body)+'</p></div>').join("")});
  const {data:{session}}=await client.auth.getSession();
  if(session){me=session.user;await loadProfile()}else{authBox.classList.remove("hidden");appBox.classList.add("hidden");msg("Войди или создай аккаунт CONNECT.");}
  client.auth.onAuthStateChange((_event,session)=>{if(!session){me=null;authBox.classList.remove("hidden");appBox.classList.add("hidden")}});
})();
