import {api} from '../core/api.js';
import {getCachedUser} from '../core/auth.js';
import {escapeHtml, openModal, closeModal, showToast} from '../core/ui.js';
const h=escapeHtml;
export async function renderUsers(container) {
  const user=getCachedUser();
  const admin=user?.Role==='Admin';
  const view=document.createElement('div');
  view.className='card';
  container.replaceChildren(view);
  view.textContent='Loading accounts…';
  let rows=[];
  try {rows=(await api.get('/api/users')).data;}
  catch(e){view.textContent=e.message;return;}
  if (!view.isConnected) return;
  view.innerHTML=`<div class="account-heading"><div><h2>${admin?'User Management':'My Profile'}</h2><p>${admin?'Create Staff accounts and grant or revoke Manager access.':'Your account details and assigned permissions.'}</p></div>${admin?'<button class="btn-primary" data-action="create">+ Create account</button>':''}</div>
    ${admin?'<label class="field account-search">Search accounts<input class="input" type="search" placeholder="ID, username, role or status"></label>':''}
    <div class="account-table-wrap"><table class="account-table"><thead><tr><th>User ID</th><th>Username</th><th>Role</th><th>Status</th>${admin?'<th>Actions</th>':''}</tr></thead><tbody></tbody></table></div>`;
  function draw(q=''){
    const matching=rows.filter(u=>[u.UserID,u.Username,u.Role,u.Status].join(' ').toLowerCase().includes(q.toLowerCase()));
    view.querySelector('tbody').innerHTML=matching.map(u=>`<tr><td>${h(u.UserID)}</td><td>${h(u.Username)}</td><td><span class="account-role ${h(u.Role.toLowerCase())}">${h(u.Role)}</span></td><td>${h(u.Status)}</td>${admin?`<td>${u.Role==='Admin'?'<span class="account-muted">Protected</span>':`<div class="account-actions"><button class="btn-secondary btn-sm" data-action="role" data-id="${h(u.UserID)}" ${u.Status!=='Active'?'disabled':''}>${u.Role==='Staff'?'Promote to Manager':'Revoke Manager'}</button><button class="btn-ghost btn-sm" data-action="edit" data-id="${h(u.UserID)}">Edit</button><button class="btn-ghost btn-sm" data-action="status" data-id="${h(u.UserID)}">${u.Status==='Active'?'Deactivate':'Activate'}</button></div>`}</td>`:''}</tr>`).join('')||`<tr><td colspan="${admin?5:4}">No accounts found.</td></tr>`;
  }
  draw();
  view.querySelector('input[type=search]')?.addEventListener('input',e=>draw(e.target.value));
  function formDialog(target){
    openModal(target?'Edit account':'Create Staff account',`<form id="account-form" class="form-stack"><label class="field">Username<input class="input" name="username" required minlength="3" maxlength="50" pattern="[a-zA-Z0-9_.\\-]+" value="${h(target?.Username||'')}" autocomplete="off"></label><label class="field">${target?'New password (leave blank to keep current)':'Initial password'}<input class="input" name="password" type="password" minlength="8" maxlength="72" ${target?'':'required'} autocomplete="new-password"></label><p class="account-muted">${target?'Role is changed separately using Promote or Revoke.':'All newly created accounts start as Staff.'}</p><p class="error-text" role="alert" id="account-error"></p><button class="btn-primary" type="submit">${target?'Save changes':'Create account'}</button></form>`);
    const form=document.getElementById('account-form');
    form.onsubmit=async e=>{
      e.preventDefault();const button=form.querySelector('button');button.disabled=true;
      const payload=Object.fromEntries(new FormData(form));if(target&&!payload.password)delete payload.password;
      try{
        if(target)await api.put('/api/users/'+encodeURIComponent(target.UserID),payload);else await api.post('/api/users',payload);
        closeModal();showToast(target?'Account updated.':'Staff account created.');if(view.isConnected)renderUsers(container);
      }catch(e){form.querySelector('#account-error').textContent=e.message;button.disabled=false;}
    };
  }
  view.addEventListener('click',async e=>{
    const button=e.target.closest('button[data-action]');if(!button||!admin)return;
    const action=button.dataset.action;
    const target=rows.find(u=>u.UserID===button.dataset.id);
    if(action==='create')return formDialog();
    if(!target||target.Role==='Admin')return;
    if(action==='edit')return formDialog(target);
    const payload=action==='role'?{role:target.Role==='Staff'?'Manager':'Staff'}:{status:target.Status==='Active'?'Inactive':'Active'};
    if(!confirm(`${action==='role'?'Change role to '+payload.role:'Change status to '+payload.status} for ${target.Username}?`))return;
    button.disabled=true;
    try{await api.put('/api/users/'+encodeURIComponent(target.UserID),payload);showToast('Account updated.');if(view.isConnected)renderUsers(container);}
    catch(e){showToast(e.message);button.disabled=false;}
  });
}
