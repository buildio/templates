import { mount } from 'svelte'
import TaskBoard from './TaskBoard.svelte'
import './theme.css'
import './lib/task-board.css'

mount(TaskBoard, { target: document.getElementById('app')! })
