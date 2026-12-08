// Optional local visual smoke test. Uses an installed Chrome and its debugging API.
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const profile = mkdtempSync(join(tmpdir(),'tripsplit-chrome-'));
const appUrl = process.env.APP_URL || 'http://127.0.0.1:3000';
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const child = spawn(chrome,['--headless=new','--disable-gpu','--no-sandbox','--no-first-run','--no-default-browser-check','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'});
let socket;
try {
  for(let i=0;i<100 && !existsSync(join(profile,'DevToolsActivePort'));i++) await new Promise(r => setTimeout(r,100));
  const port = readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r,j) => {socket.onopen=r;socket.onerror=j;});
  let next=0; const pending = new Map();
  socket.onmessage = e => {const m=JSON.parse(e.data); if(m.id) {const p=pending.get(m.id); pending.delete(m.id); m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result);}};
  const call = (method,params={}) => new Promise((resolve,reject) => {const id=++next;const timeout=setTimeout(() => {pending.delete(id);reject(Error('Browser command timed out: '+method));},10000);pending.set(id,{resolve:r=>{clearTimeout(timeout);resolve(r);},reject:e=>{clearTimeout(timeout);reject(e);}});socket.send(JSON.stringify({id,method,params}));});
  const evaluate = async expression => {const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  const wait = async expression => {for(let i=0;i<100;i++){if(await evaluate(expression))return;await new Promise(r => setTimeout(r,100));}throw Error('Timed out: '+expression);};
  mkdirSync('screenshots',{recursive:true});
  const screenshot = async name => {const r=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});writeFileSync('screenshots/'+name+'.png',Buffer.from(r.data,'base64'));};
  await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:appUrl});
  await wait("document.querySelector('#join button:last-child')?.textContent.includes('ready-made')");
  await screenshot('landing');
  await evaluate("document.querySelector('#join button:last-child').click()");
  await wait("document.querySelector('#workspace')?.hidden === false");
  assert.equal(await evaluate("document.querySelectorAll('.expense').length"),3);
  await evaluate("document.querySelector('[data-tab=settlement]').click()");
  assert.equal(await evaluate("document.querySelectorAll('.payment').length"),3);
  assert.ok((await evaluate("document.querySelector('#panel').textContent")).includes('4,900'));
  await screenshot('settlement');
  await evaluate("document.querySelector('[data-tab=route]').click()");
  await evaluate("document.querySelectorAll('[data-route-op=insert]')[1].click()");
  await evaluate("document.querySelectorAll('.stop')[2].querySelector('[name=name]').value='Ajmer'; document.querySelector('#route').requestSubmit()");
  await wait("document.querySelector('#message').textContent.startsWith('Saved')");
  assert.equal(await evaluate("document.querySelectorAll('.stop').length"),5);
  await evaluate("document.querySelector('[data-tab=expenses]').click()");
  // A Day 2 expense must exclude the Day 4 joiner by default.
  await evaluate("var f=document.querySelector('#expense');f.elements.at.value='2026-12-08T18:00';f.elements.at.dispatchEvent(new Event('change',{bubbles:true}))");
  assert.equal(await evaluate("document.querySelectorAll('[name=participant]:disabled').length"),1);
  // Exercise validation and successful submission through the actual UI.
  await evaluate("f.elements.title.value='Browser test';f.elements.amount.value='100';f.requestSubmit()");
  await wait("document.querySelectorAll('.expense').length === 4");
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await screenshot('mobile-expenses');
  assert.equal(await evaluate('document.documentElement.scrollWidth > window.innerWidth'),false);
  assert.equal(await evaluate("fetch('/guide.html').then(r=>r.text()).then(html=>new DOMParser().parseFromString(html,'text/html').querySelectorAll('.guide pre').length)"),9);
  console.log('Browser checks passed: landing, demo, analysis, route insertion/save, late-joiner defaults, expense submit, mobile overflow.');
} finally {socket?.close();child.kill();}
