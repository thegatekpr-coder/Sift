const DEFAULTS={siftEnabled:true,siftMuteEnabled:true,siftMuteMs:1400,siftSkipEnabled:false,siftFastForwardEnabled:false,siftSkipSec:15};
const $=id=>document.getElementById(id);
const tabMain=$("tabMain"),tabSettings=$("tabSettings"),panelMain=$("panelMain"),panelSettings=$("panelSettings");
tabMain.onclick=()=>{tabMain.classList.add("active");tabSettings.classList.remove("active");panelMain.classList.add("active");panelSettings.classList.remove("active");};
tabSettings.onclick=()=>{tabSettings.classList.add("active");tabMain.classList.remove("active");panelSettings.classList.add("active");panelMain.classList.remove("active");};
function load(){chrome.storage.sync.get(DEFAULTS,d=>{
  $("siftEnabled").checked=!!d.siftEnabled;
  $("siftMuteEnabled").checked=!!d.siftMuteEnabled;
  $("siftSkipEnabled").checked=!!d.siftSkipEnabled;
  $("siftFastForwardEnabled").checked=!!d.siftFastForwardEnabled;
  $("siftMuteMs").value=Number(d.siftMuteMs)||1400;
  $("siftSkipSec").value=Number(d.siftSkipSec)||15;
});}
function save(patch){chrome.storage.sync.set(patch);}
$("siftEnabled").onchange=e=>save({siftEnabled:e.target.checked});
$("siftMuteEnabled").onchange=e=>save({siftMuteEnabled:e.target.checked});
$("siftSkipEnabled").onchange=e=>{
  const on=e.target.checked;
  if(on){$("siftFastForwardEnabled").checked=false;save({siftSkipEnabled:true,siftFastForwardEnabled:false});}
  else save({siftSkipEnabled:false});
};
$("siftFastForwardEnabled").onchange=e=>{
  const on=e.target.checked;
  if(on){$("siftSkipEnabled").checked=false;save({siftFastForwardEnabled:true,siftSkipEnabled:false});}
  else save({siftFastForwardEnabled:false});
};
$("siftMuteMs").onchange=e=>save({siftMuteMs:Math.max(200,Number(e.target.value)||1400)});
$("siftSkipSec").onchange=e=>save({siftSkipSec:Math.max(3,Number(e.target.value)||15)});
load();
