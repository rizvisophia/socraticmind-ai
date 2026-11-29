/* The browser sends a message to our backend. No canned replies or provider credentials live here. */
const $ = id => document.getElementById(id);
let session, busy = false, selectedImage = null, turns = 0;
let retry = null;
function notice(message = '', error = false) {
  $('notice').hidden = !message; $('notice').textContent = message;
  $('notice').classList.toggle('error',error);
}
function controls() {
  const enabled = Boolean(session?.authorized && session?.configured && !busy);
  for (const id of ['message','send','attach']) $(id).disabled = !enabled;
  for (const id of ['hint','smaller']) $(id).disabled = !enabled || turns === 0;
  for (const id of ['newChat','course','level','removeImage']) $(id).disabled = busy || !session?.authorized;
  $('busyText').textContent = busy ? 'Thinking with you…' : '';
}
async function api(path, body) {
  const response = await fetch(path, {
    method:'POST', credentials:'same-origin',
    headers:{ 'Content-Type':'application/json', 'X-CSRF-Token':session.csrf },
    body:JSON.stringify(body), signal:AbortSignal.timeout(140000),
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error?.message || 'Request failed.'); error.code = data.error?.code; throw error;
  }
  return data;
}
function scroll() { $('messages').scrollTop = $('messages').scrollHeight; }
function renderMessage(role, content, imageData) {
  $('welcome').hidden = true; $('messages').hidden = false;
  const article = document.createElement('article'); article.className = `message ${role}`;
  if (role === 'assistant') {const author=document.createElement('div'); author.className='author';author.textContent='✳ SocraticMind';article.append(author);}
  const body = document.createElement('div');body.className='body';body.textContent=content;article.append(body);
  if (imageData) {const img=document.createElement('img');img.src=imageData;img.alt='Student-provided learning image';article.append(img);}
  $('messages').append(article);scroll();return article;
}
function attachment(value = null, name = '') {
  selectedImage = value;$('attachment').hidden=!value;$('filename').textContent=name;
  if (value) $('preview').src=value;else $('preview').removeAttribute('src');
  $('imageFile').value='';
}
function updateTitle() { $('conversationTitle').textContent = session.course || 'Your thinking partner'; }
async function initialize() {
  busy=true;controls();
  try {
    const response=await fetch('/api/session',{credentials:'same-origin'});
    if(!response.ok) throw new Error('Could not start a session. Please reload.');
    session=await response.json();turns=session.turns;
    $('connection').textContent=session.configured?'AI connection configured':'Setup required';
    $('course').value=session.course;$('level').value=session.level;updateTitle();
    $('messages').replaceChildren();
    session.transcript.forEach(item=>renderMessage(item.role,item.text,item.image));
    $('login').hidden=session.authorized;
    if(!session.configured) notice(`The host must configure ${session.missing.join(' and ')} before AI tutoring is available. No scripted replies are used.`);
  }catch(error){notice(error.message,true);$('connection').textContent='Server unavailable';}
  finally{busy=false;controls();}
}
async function newConversation() {
  if(busy||!session?.authorized)return;
  busy=true;controls();
  try{
    const context={course:$('course').value.trim(),level:$('level').value};
    await api('/api/conversation',context);session={...session,...context};turns=0;retry=null;
    $('messages').replaceChildren();$('messages').hidden=true;$('welcome').hidden=false;
    $('message').value='';attachment();updateTitle();
    if(session.configured)notice();
  }catch(error){notice(error.message,true);}
  finally{busy=false;controls();$('message').focus();}
}
async function sendMessage(override) {
  const message=(override || $('message').value).trim();
  if(!message||busy||!session?.authorized||!session.configured)return;
  if(message.length>4000)return notice('Keep your message under 4000 characters.',true);
  const imageData=selectedImage;
  const sameRetry=retry?.message===message&&retry?.image===imageData;
  const requestId=sameRetry?retry.requestId:crypto.randomUUID();
  retry={message,image:imageData,requestId};
  busy=true;controls();notice();
  let userNode, pending;
  try{
    if(turns===0&&!sameRetry){
      const context={course:$('course').value.trim(),level:$('level').value};
      await api('/api/conversation',context);session={...session,...context};updateTitle();
    }
    userNode=renderMessage('user',message,imageData);
    pending=renderMessage('assistant','Thinking with you…');
    const data=await api('/api/chat',{message,image:imageData,requestId});
    pending.querySelector('.body').textContent=data.reply;turns=data.turns;
    $('message').value='';attachment();retry=null;scroll();
  }catch(error){
    // Keep the draft and attachment. Reusing the request ID makes a retry safe if the
    // provider succeeded but the browser lost the HTTP response.
    pending?.remove();userNode?.remove();
    if(override)$('message').value=message;
    notice(error.message+' Your message is still available to retry.',true);
  }finally{busy=false;controls();$('message').focus();}
}
$('chatForm').addEventListener('submit',e=>{e.preventDefault();sendMessage();});
$('message').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendMessage();}});
$('newChat').addEventListener('click',newConversation);
$('hint').addEventListener('click',()=>sendMessage('Please give me one small hint for the current question.'));
$('smaller').addEventListener('click',()=>sendMessage('Please break the current idea into a smaller step.'));
$('removeImage').addEventListener('click',()=>attachment());
$('attach').addEventListener('click',()=>$('imageFile').click());
$('imageFile').addEventListener('change',async e=>{
  const file=e.target.files[0];if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>512*1024){$('imageFile').value='';return notice('Choose a PNG, JPEG, or WebP image of 512 KB or less.',true);}
  busy=true;controls();
  try{
    const value=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read this image.'));reader.readAsDataURL(file);});
    attachment(value,file.name);notice();
  }catch(error){notice(error.message,true);}finally{busy=false;controls();}
});
$('login').addEventListener('submit',async e=>{
  e.preventDefault();$('loginError').textContent='';
  try{await api('/api/login',{code:$('accessCode').value});$('accessCode').value='';session.authorized=true;$('login').hidden=true;controls();}
  catch(error){$('loginError').textContent=error.message;}
});
initialize();
