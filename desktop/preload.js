/**
 * <summary>
 * [Desktop] Cho trang Studio biết đang chạy trong app cài trên máy: window.everlynDesktop = { version, projectsDir }.
 * Chỉ đọc thông tin, không cho trang dùng Node hay ghi tệp.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
try { contextBridge.exposeInMainWorld('everlynDesktop', Object.freeze(ipcRenderer.sendSync('everlyn:info') || {})); } catch (e) {}
