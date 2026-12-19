'use strict';
// Loaded before app.js. Local mode is selected only by the explicit empty config.
// Access control and inventory rules are enforced by PostgreSQL, never by this gate.
const settings = window.SANAD_CONFIG;
const shared = !(settings && settings.url === '' && settings.publishableKey === '');
const onDesk = () => ['#staff','#staff-dashboard'].includes(location.hash);
let visitors, employees, deskAccess = false, writing = false, loading = false;
let generation = 0, previous = '', connected = false, failed = false;
const blankInventory = () => ({chairs:[],loans:[],offers:[],busy:[]});

function connection(state) {
  const badge = $('connection');
  badge.dataset.state = state;
  const titles = {
    local: ['Local demo · Saved on this device only','تجربة محلية · البيانات محفوظة على هذا الجهاز فقط'],
    connecting: ['Connecting to the shared inventory…','جارٍ الاتصال بالمخزون المشترك…'],
    online: ['Shared demo · Refreshes every 10 seconds','تجربة مشتركة · تحديث كل ١٠ ثوانٍ'],
    saving: ['Saving…','جارٍ الحفظ…'],
    error: ['Sync unavailable. Check the connection or configuration.','المزامنة غير متاحة. تحقق من الاتصال والإعدادات.']
  };
  badge.textContent = t(...titles[state]);
  $('refresh').hidden = !shared;
  $('refresh').textContent = t('Refresh','تحديث');
  $('refresh').disabled = writing || loading;
}
function configureCopy() {
  if (shared) {
    const note = $('booking-notice');
    note.dataset.en = 'One sample day in UAE time. Use this browser to manage your own reservations.';
    note.dataset.ar = 'يوم تجريبي بتوقيت الإمارات. استخدم هذا المتصفح لإدارة حجوزاتك.';
    note.textContent = t(note.dataset.en,note.dataset.ar);
  }
  connection(!shared?'local':failed?'error':writing?'saving':connected?'online':'connecting');
}
function gate() {
  if (!shared) return;
  const locked = onDesk() && !(deskAccess && db.desk);
  $('staff-login').hidden = !locked;
  document.querySelector('.staff-nav').hidden = !onDesk() || locked;
  $('sign-out').hidden = !deskAccess;
  if (onDesk() && !locked) {
    $('staff-dashboard').hidden = location.hash !== '#staff-dashboard';
    $('staff').hidden = location.hash !== '#staff';
  }
  if (locked) {
    $('staff-dashboard').hidden = true;
    $('staff').hidden = true;
    document.title = 'Staff sign in | SANAD at Liwa';
  }
}
function resetView() {
  generation++;
  previous = '';
  loading = false;
  db = blankInventory();
  render();
  renderDonations();
  renderDonorReward();
  gate();
}
function loadSDK() {
  if (window.supabase?.createClient) return Promise.resolve();
  return new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'supabase.js';
    script.onload = resolve;
    script.onerror = () => reject(Error('SDK_UNAVAILABLE'));
    document.head.append(script);
  });
}
async function request(client,name,params) {
  const {data,error} = await client.rpc(name,params).abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return data;
}
function hint(error) {
  const code = error?.message || '';
  if (/NOT_AVAILABLE|RECORD_CHANGED|23505/.test(code)) return t('That record changed. Check the refreshed availability.','تغيّلت البيانات. تحقق من التوفر بعد التحديث.');
  if (code.includes('STAFF_REQUIRED')) return 'Staff authorization required. Sign in again.';
  if (code.includes('DEMO_LIMIT')) return 'Demo offer limit reached. Try again later.';
  if (code.includes('PHOTO_TOO_LARGE')) return 'Please use a smaller photo.';
  if (code.includes('GUEST_LOGIN')) return t('Visitor sign-in failed. Check anonymous sign-ins and try again.','تعذر تسجيل دخول الزائر. أعد المحاولة.');
  return t('Could not confirm the change. Refresh and check before retrying.','تعذر تأكيد العملية. حدّث البيانات وتحقق منها قبل إعادة المحاولة.');
}
async function pull(force=false) {
  if (!visitors || (loading && !force) || (writing && !force)) return;
  const desk = onDesk() && deskAccess;
  const seq = ++generation;
  loading = true;
  try {
    const snapshot = await request(desk ? employees : visitors,'sanad_snapshot',{p_desk:desk});
    if (seq !== generation) return;
    if (!snapshot || !Array.isArray(snapshot.chairs) || snapshot.desk !== desk) throw Error('INVALID_RESPONSE');
    const value = JSON.stringify(snapshot);
    const changed = value !== previous || failed;
    previous = value;
    connected = true;
    failed = false;
    if (changed || force) {
      db = snapshot;
      render();
      renderDonations();
      renderDonorReward();
    }
    gate();
    return true;
  } catch (error) {
    if (seq !== generation) return;
    failed = true;
    connected = false;
    if (desk) {
      deskAccess = false;
      resetView();
      $('login-status').textContent = 'Could not verify staff access. Sign in again.';
    }
    reserve.disabled = true;
    connection('error');
    return false;
  } finally {
    if (seq === generation) loading = false;
    configureCopy();
  }
}
async function commitChange(actionName,params,afterSave) {
  if (writing) return false;
  const isStaff = onDesk();
  if (!connected || !visitors || (isStaff && !deskAccess)) {
    notify(t('Reconnect before saving.','أعد الاتصال قبل الحفظ.'));
    return false;
  }
  writing = true;
  generation++;
  loading = false;
  connection('saving');
  $('message').textContent = '';
  let saved = false;
  try {
    const client = isStaff ? employees : visitors;
    if (!isStaff) {
      const {data,error} = await visitors.auth.getSession();
      if (error) throw Error('GUEST_LOGIN');
      if (!data.session) {
        const signin = await visitors.auth.signInAnonymously();
        if (signin.error || !signin.data.session) throw Error('GUEST_LOGIN');
      }
    }
    const result = await request(client,'sanad_change',{p_action:actionName,p_data:params});
    saved = true;
    if (afterSave) afterSave(result);
    if (!await pull(true)) notify(t('Saved. Refresh to see the latest records.','تم الحفظ. حدّث لعرض أحدث السجلات.'));
    return true;
  } catch (e) {
    await pull(true);
    notify(hint(e));
    return saved;
  } finally {
    writing = false;
    configureCopy();
  }
}
async function showPrivatePhoto(ref,button,container) {
  if (!deskAccess || !onDesk()) return;
  button.disabled = true;
  try {
    const {photo} = await request(employees,'sanad_change',{p_action:'photo',p_data:{reference:ref}});
    if (deskAccess && onDesk() && photo?.startsWith('data:image/jpeg;base64,')) {
      const img = node('img',null,'donation-photo');
      img.alt = 'Chair offered for donation';
      img.src = photo;
      container.replaceChildren(img);
    }
  } catch { notify('Photo unavailable. Check staff access.'); }
  finally { button.disabled = false; }
}
async function startShared() {
  configureCopy();
  if (!shared) return;
  gate();
  try {
    if (!settings || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(settings.url)
      || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(settings.publishableKey)) throw Error('INVALID_CONFIG');
    await loadSDK();
    const create = (name,persist) => window.supabase.createClient(settings.url,settings.publishableKey,{
      auth:{storageKey:'sanad-'+new URL(settings.url).hostname+'-'+name,
        persistSession:persist,autoRefreshToken:true,detectSessionInUrl:false}
    });
    visitors = create('visitor',true);
    employees = create('staff',false);
    await pull(true);
    setInterval(()=>{ if(!document.hidden && !writing) pull(); },10000);
    window.addEventListener('focus',()=>{ if(!writing) pull(); });
  } catch { failed = true; connection('error'); }
}
function routeSync() {
  if (!shared) return;
  if (Boolean(db.desk) !== (onDesk() && deskAccess)) resetView();
  gate();
  if (!writing) pull(true);
}
function attachBackend() {
  // Discard the unused implicit session returned by email verification.
  // Staff sign in explicitly to claim their reserved access.
  if (new URLSearchParams(location.search).has('staff-confirmed')) {
    history.replaceState(null,'',location.pathname + '#staff');
    showPage(false);
  }
  $('refresh').onclick = () => visitors ? pull(true) : location.reload();
  $('login-form').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const buttons = [...form.querySelectorAll('button')];
    const output = $('login-status');
    buttons.forEach(button=>button.disabled=true);
    output.textContent = 'Checking staff access…';
    try {
      if (!employees) throw Error('NO_CLIENT');
      const email = $('staff-email').value.trim();
      const password = $('staff-password').value;
      if (event.submitter?.value === 'activate') {
        if (password.length < 8) {
          output.textContent = 'Choose a password of at least 8 characters.';
          return;
        }
        const redirect = location.origin + location.pathname + '?staff-confirmed=1';
        const {data,error} = await employees.auth.signUp({
          email,password,options:{emailRedirectTo:redirect}
        });
        if (error) throw Error('ACTIVATION_FAILED');
        if (!data.session) {
          output.textContent = 'Check your email for the verification link, then return to Staff and sign in. If you already have an account, use Sign in.';
          return;
        }
      } else {
        const {error} = await employees.auth.signInWithPassword({email,password});
        if (error) throw Error('LOGIN_FAILED');
      }
      if (!onDesk()) throw Error('LOGIN_FAILED');
      const {data:claimed,error:claimError} = await employees.rpc('sanad_claim_staff').abortSignal(AbortSignal.timeout(15000));
      if (claimError || claimed !== true) throw Error('STAFF_REQUIRED');
      deskAccess = true;
      if (!await pull(true) || !db.desk) throw Error('STAFF_REQUIRED');
      output.textContent = '';
      showPage(true);
    } catch {
      deskAccess = false;
      if (db.desk) resetView();
      gate();
      output.textContent = 'Access denied. Check the account, staff list and connection.';
      if (employees) await employees.auth.signOut({scope:'local'}).catch(()=>{});
    } finally { $('staff-password').value=''; buttons.forEach(button=>button.disabled=false); }
  };
  $('sign-out').onclick = async () => {
    deskAccess = false;
    resetView();
    $('login-form').reset();
    $('login-status').textContent = 'Signed out.';
    await employees.auth.signOut({scope:'local'}).catch(()=>{});
    await pull(true);
  };
  startShared();
}
