import '@fontsource-variable/cormorant-garamond';
import '@fontsource-variable/source-sans-3';
import './style.css';
import './ui/ui.css';
import './ui/creator.css';
import './ui/home.css';
import './ui/tutorial.css';
import { Game } from './Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

new Game(canvas, uiRoot);
