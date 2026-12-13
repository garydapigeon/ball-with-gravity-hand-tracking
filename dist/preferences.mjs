const paths = {
  mute:'M3 9H7L12 5V19L7 15H3Z M16 9L22 15M22 9L16 15',
  audio:'M3 9H7L12 5V19L7 15H3Z M16 9Q19 12 16 15 M19 6Q25 12 19 18',
  help:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M9 9Q9 5 13 6Q18 8 13 11Q12 12 12 13 M12 17V17.1',
  settings:'M3 6H10M14 6H21M3 17H6M10 17H21 M14 6A2 2 0 1 1 10 6A2 2 0 1 1 14 6 M10 17A2 2 0 1 1 6 17A2 2 0 1 1 10 17',
  camera:'M4 6H14Q16 6 16 8V16Q16 18 14 18H4Q2 18 2 16V8Q2 6 4 6 M16 10L22 7V17L16 14',
  scenery:'M2 19L9 7L16 19Z M13 13L17 9L23 19H16 M20 5A2 2 0 1 1 16 5A2 2 0 1 1 20 5',
};
const $ = id => document.getElementById(id);
function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',paths[name]);
  svg.append(path);
  return svg;
}
export function preferences(storage, refresh) {
  let saved;
  try { saved=JSON.parse(storage.getItem('fingertip-settings-v1')); } catch {}
  const prefs={display:'theme',theme:'auto',volume:65,sound:false,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,...saved};
  let audio;
  function activate() {
    if(!prefs.sound || !window.AudioContext) return;
    audio ??= new AudioContext();
    if(audio.state==='suspended') audio.resume().catch(()=>{});
  }
  function play(event) {
    if(!audio || !prefs.sound || !Number(prefs.volume)) return;
    const notes={win:[494,622,740,988],loss:[247,165],start:[440,660],portal:[660,880],bounce:[392,587],click:[523]};
    notes[event].forEach((hz,i)=>{
      const tone=audio.createOscillator();
      const volume=audio.createGain();
      const t=audio.currentTime+i*.085;
      tone.frequency.value=hz;
      volume.gain.setValueAtTime(.001,t);
      volume.gain.exponentialRampToValueAtTime(.085*prefs.volume/100,t+.009);
      volume.gain.exponentialRampToValueAtTime(.001,t+.14);
      tone.connect(volume).connect(audio.destination);
      tone.start(t);
      tone.stop(t+.16);
    });
  }
  function apply() {
    document.documentElement.classList.toggle('reduced',prefs.reduce);
    $('volume').value=prefs.volume;
    $('sound').checked=prefs.sound;
    $('reduce').checked=prefs.reduce;
    $('display').value=prefs.display;
    $('theme').value=prefs.theme;
    $('mute').replaceChildren(icon(prefs.sound?'audio':'mute'));
    $('mute').setAttribute('aria-pressed',String(prefs.sound));
    $('mute').title=prefs.sound?'Mute sound':'Enable sound';
    $('scenery').setAttribute('aria-pressed',String(prefs.display==='theme'));
    $('feed').setAttribute('aria-pressed',String(prefs.display==='camera'));
  }
  function change(key,value) {
    prefs[key]=value;
    try { storage.setItem('fingertip-settings-v1',JSON.stringify(prefs)); } catch {}
    apply();
    if(key==='sound' && value) {activate();play('click');}
    refresh();
  }
  for(const name of ['settings','help','camera','scenery','feed']) $(name).prepend(icon(name==='feed'?'camera':name));
  for(const key of ['display','theme','reduce','sound']) $(key).onchange=event=>change(key,event.target.type==='checkbox'?event.target.checked:event.target.value);
  $('volume').oninput=()=>change('volume',Number($('volume').value));
  $('mute').onclick=()=>change('sound',!prefs.sound);
  $('scenery').onclick=()=>change('display','theme');
  $('feed').onclick=()=>change('display','camera');
  apply();
  return {prefs,activate,play};
}
