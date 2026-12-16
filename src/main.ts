/**
 * 入口：创建 Game 并启动。
 */
import './styles/game.css';
import { Game } from './core/Game';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('未找到 #game 画布');

new Game(canvas).start();
