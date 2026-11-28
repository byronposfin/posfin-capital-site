import {PROPERTY_FIELDS,propertyFieldVisible} from './ff-properties.js';
import {bindMoneyInput,bindPostcode} from './ff-inputs.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function createPropertyEditor(host){
 let entries=[];
 host.innerHTML='<h3>Your property portfolio</h3><label class="l" for="total_properties_owned">How many properties do you own in total?</label><select id="total_properties_owned"><option value="">Please select</option><option value="0">0</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5+</option></select><div class="err" id="e_total_properties_owned"></div><p>This is a portfolio count, not a request to offer every property as security.</p><h3>Additional properties offered as security</h3><p id="additionalCount">0 additional properties</p><p>Optional. Add only properties you would like us to consider for this enquiry.</p><div id="additional_properties" tabindex="-1"></div><div class="err" id="e_additional_properties"></div><button type="button" id="addProperty">Add property</button>';
 const list=host.querySelector('#additional_properties');
 function data(){return entries.map(e=>{const p={property_id:e.id,second_charges:[]};for(const input of e.node.querySelectorAll('[data-field]'))if(!input.disabled)p[input.dataset.field]=input.value;for(const row of e.node.querySelectorAll('[data-charge]'))if(!row.closest('[hidden]'))p.second_charges.push({lender:row.querySelector('[data-lender]').value,balance:row.querySelector('[data-balance]').value});return p;});}
 function counts(){host.querySelector('#additionalCount').textContent=entries.length+' additional '+(entries.length===1?'property':'properties');host.querySelector('#addProperty').disabled=entries.length>=10;entries.forEach((e,i)=>{e.node.querySelector('h4').textContent='Additional property '+(i+1);e.node.querySelectorAll('[data-field]').forEach(input=>{const key=input.dataset.field;input.id=`prop_${i}_${key}`;const err=input.closest('[data-wrap]')?.querySelector(`[data-err="${key}"]`);if(err)err.id=`e_prop_${i}_${key}`;});e.node.querySelectorAll('[data-charge]').forEach((row,j)=>{const lender=row.querySelector('[data-lender]'),balance=row.querySelector('[data-balance]');if(lender)lender.id=`prop_${i}_charge_${j}_lender`;if(balance)balance.id=`prop_${i}_charge_${j}_balance`;const lenderErr=row.querySelector('[data-err="lender"]'),balanceErr=row.querySelector('[data-err="balance"]');if(lenderErr)lenderErr.id=`e_prop_${i}_charge_${j}_lender`;if(balanceErr)balanceErr.id=`e_prop_${i}_charge_${j}_balance`;});});}
 function addCharge(section,value={}){const row=document.createElement('div');row.dataset.charge='1';row.innerHTML='<label class="l">Charge holder / lender<input data-lender maxlength="100" autocomplete="off"></label><div class="err" data-err="lender"></div><label class="l">Balance (£), or Not sure<input data-balance inputmode="numeric" autocomplete="off"></label><div class="err" data-err="balance"></div><button type="button">Remove charge</button>';row.querySelector('[data-lender]').value=value.lender||'';row.querySelector('[data-balance]').value=value.balance===null?'Not sure':(value.balance??'');bindMoneyInput(row.querySelector('[data-balance]'));row.querySelector('button').onclick=()=>{row.remove();counts();};section.querySelector('.charges').append(row);counts();}
 function add(value={}){
  const id=value.property_id||'security-'+crypto.randomUUID(),node=document.createElement('section');node.style='border:1px solid #d5dfdf;border-radius:14px;padding:16px;margin:16px 0';node.innerHTML='<h4></h4>'+PROPERTY_FIELDS.map(([key,label,type])=>`<div data-wrap="${key}"><label class="l">${label}${Array.isArray(type)?`<select data-field="${key}"><option value="">Please select</option>${type.map(v=>`<option>${esc(v)}</option>`).join('')}</select>`:`<input data-field="${key}" ${type==='money'?'inputmode="numeric"':''} maxlength="200" autocomplete="off">`}</label><div class="err" data-err="${key}"></div></div>`).join('')+'<div class="extraCharges" hidden><div class="charges"></div><button type="button" class="addCharge">Add secured charge</button></div><button type="button" class="removeProperty" style="margin-top:14px">Remove property</button>';
  list.append(node);entries.push({id,node});
  for(const [key,,type] of PROPERTY_FIELDS){const input=node.querySelector(`[data-field="${key}"]`);const raw=value[key];input.value=type==='money'&&raw===null?'Not sure':(raw??'');if(type==='money')bindMoneyInput(input);if(type==='postcode')bindPostcode(input);}
  const pc=node.querySelector('[data-field="postcode"]'),address=node.querySelector('[data-field="address"]');
  const finder=document.createElement('div');finder.innerHTML='<button type="button" class="btn btn-teal find-address">Find address</button><select aria-label="Choose additional property address" hidden></select><p class="address-message" role="status"></p>';pc.parentElement.after(finder);
  let generation=0,rows=[];pc.addEventListener('input',()=>{generation++;finder.querySelector('select').hidden=true;});
  finder.querySelector('button').onclick=async()=>{const n=++generation,btn=finder.querySelector('button'),select=finder.querySelector('select'),status=finder.querySelector('p');btn.disabled=true;status.textContent='Finding addresses…';try{const response=await fetch('/api/address-lookup?postcode='+encodeURIComponent(pc.value)),j=await response.json();if(n!==generation)return;if(!response.ok)throw new Error(j.error||'Enter the address manually.');rows=j.addresses||[];select.innerHTML='<option value="">Choose address</option>'+rows.map((a,i)=>`<option value="${i}">${esc(a.address)}</option>`).join('');select.hidden=!rows.length;status.textContent=rows.length?'Choose an address or enter it manually.':'No addresses found. Enter the address manually.';}catch(e){if(n===generation)status.textContent=e.message;}finally{btn.disabled=false;}};
  finder.querySelector('select').onchange=e=>{const row=rows[e.target.value];if(row){address.value=row.address;address.dispatchEvent(new Event('input',{bubbles:true}));}};
  const chargeSection=node.querySelector('.extraCharges');(value.second_charges||[]).forEach(c=>addCharge(chargeSection,c));
  function sync(){const p=Object.fromEntries([...node.querySelectorAll('[data-field]')].map(i=>[i.dataset.field,i.value]));for(const [key] of PROPERTY_FIELDS){const input=node.querySelector(`[data-field="${key}"]`);const visible=propertyFieldVisible(key,p);input.disabled=!visible;node.querySelector(`[data-wrap="${key}"]`).hidden=!visible;}chargeSection.hidden=p.has_second_charges!=='Yes';}
  node.addEventListener('input',sync);node.addEventListener('change',sync);node.querySelector('.addCharge').onclick=()=>addCharge(chargeSection);node.querySelector('.removeProperty').onclick=()=>{entries=entries.filter(e=>e.id!==id);node.remove();counts();};sync();counts();
 }
 const countSelect=host.querySelector('#total_properties_owned');
 function cardBlank(entry){return [...entry.node.querySelectorAll('[data-field]')].every(input=>!String(input.value||'').trim());}
 countSelect.addEventListener('change',()=>{
  delete countSelect.dataset.preserve;
  const n=Number(countSelect.value);
  const target=!Number.isFinite(n)?null:(n<=1?0:Math.min(n,5));
  if(target==null) return;
  while(entries.length<target && entries.length<10) add();
  while(entries.length>target && cardBlank(entries[entries.length-1])){entries.pop().node.remove();}
  counts();
 });
 host.querySelector('#addProperty').onclick=()=>add();
 return {collect:()=>({total_properties_owned:countSelect.dataset.preserve||countSelect.value,additional_properties:data()}),fill:a=>{
  const raw=a.total_properties_owned;
  const n=raw===''||raw==null?NaN:Number(raw);
  if(!Number.isFinite(n)){countSelect.value='';delete countSelect.dataset.preserve;}
  else if(n>=5){countSelect.value='5';if(n>5)countSelect.dataset.preserve=String(n);else delete countSelect.dataset.preserve;}
  else {countSelect.value=String(n);delete countSelect.dataset.preserve;}
  entries=[];list.innerHTML='';(a.additional_properties||[]).forEach(add);counts();
 }};
}
