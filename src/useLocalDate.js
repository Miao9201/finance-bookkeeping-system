import {ref,onMounted,onUnmounted} from 'vue';
import {today} from './api.js';

export function useLocalDate(onChange) {
  const day=ref(today());
  let timer;
  const refresh=()=>{const next=today();if(next!==day.value){day.value=next;onChange?.();}};
  onMounted(()=>{
    timer=setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
  });
  onUnmounted(()=>{clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);});
  return day;
}
