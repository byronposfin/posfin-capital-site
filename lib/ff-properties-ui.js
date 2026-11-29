export function createPropertyEditor(host){
 host.innerHTML='<h3>Your property portfolio</h3><label class="l" for="total_properties_owned">How many properties do you own in total?</label><select id="total_properties_owned"><option value="">Please select</option><option value="0">0</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5+</option></select><div class="err" id="e_total_properties_owned"></div><p>This is a portfolio count, not a request to offer every property as security.</p>';
 const countSelect=host.querySelector('#total_properties_owned');
 countSelect.addEventListener('change', () => { delete countSelect.dataset.preserve; });
 return {collect:()=>({total_properties_owned:countSelect.dataset.preserve||countSelect.value}),fill:a=>{
  const raw=a&&a.total_properties_owned;
  const value=raw==null?'':String(raw);
  if(value && ![...countSelect.options].some(option=>option.value===value)){
   countSelect.dataset.preserve=value;
   countSelect.value='';
  } else {
   delete countSelect.dataset.preserve;
   countSelect.value=value;
  }
 }};
}
