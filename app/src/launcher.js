import { createApp } from 'vue';
import './style.css';
import Launcher from './views/Launcher.vue';

document.body.classList.add('launcher');
createApp(Launcher).mount('#app');
