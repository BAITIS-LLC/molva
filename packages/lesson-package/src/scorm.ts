import type { PackageInput, QuizData } from "./types";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** SCORM 1.2 imsmanifest.xml — single SCO, assets = player + media. */
export function scormManifest(input: PackageInput, orgId = "lesson"): string {
  const title = esc(input.title);
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${orgId}" version="1.2"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="ORG-1">
    <organization identifier="ORG-1">
      <title>${title}</title>
      <item identifier="ITEM-1" identifierref="RES-1">
        <title>${title}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES-1" type="webcontent" adlcp:scormtype="sco" href="index.html">
      <file href="index.html"/>
      <file href="video.mp4"/>
      <file href="package.json"/>
    </resource>
  </resources>
</manifest>
`;
}

/**
 * Self-contained SCO player: <video> + chapter nav + quiz UI.
 * Finds the SCORM 1.2 API in parent/opener frames; degrades to preview mode.
 * Commits: lesson_status (passed/completed), score.raw (percent), session_time.
 */
export function scormPlayerHtml(input: PackageInput): string {
  const durationSec = input.durationFrames / input.fps;
  const quizList = input.quizOrder
    .map((name) => ({ name, q: input.quizzes[name] }))
    .filter((e): e is { name: string; q: QuizData } => Boolean(e.q));
  const chapters = input.chapters.map((c) => ({
    title: c.title,
    t: +(c.frame / input.fps).toFixed(2),
  }));
  const cfg = JSON.stringify({
    title: input.title,
    chapters,
    quizzes: quizList,
    passScore: 70,
  });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(input.title)}</title>
<style>
body{margin:0;background:#141414;color:#F3F4F6;font-family:system-ui,sans-serif}
main{max-width:960px;margin:0 auto;padding:24px}
.stage{position:relative}
video{width:100%;border-radius:12px;background:#000}
.presenter-note{position:absolute;left:76%;top:52%;width:20%;height:28%;margin:0;display:flex;align-items:flex-end;justify-content:center;color:#C7D2FE;font-size:12px;pointer-events:none}
video[data-presenter="baked"] + .presenter-note{opacity:0}
.ch{display:inline-block;margin:4px 8px 4px 0;padding:6px 12px;border:1px solid #2E2E2E;border-radius:999px;color:#C7D2FE;cursor:pointer;font-size:14px}
.ch:hover{border-color:#7A84FF}
.opt{display:block;width:100%;text-align:left;margin:8px 0;padding:14px;border:1px solid #2E2E2E;border-radius:10px;background:#1C1C1E;color:#F3F4F6;font-size:17px;cursor:pointer}
.opt.ok{border-color:#35C89A;color:#35C89A}
.opt.bad{opacity:.45}
.exp{border-left:3px solid #7A84FF;padding:12px 16px;background:#1C1C1E;border-radius:8px;margin-top:12px;color:#C7D2FE}
h1{font-size:22px}h2{font-size:18px;margin-top:32px}
#status{color:#9CA3AF;font-size:14px;margin-top:16px}
</style></head><body><main>
<h1>${esc(input.title)}</h1>
<div class="stage">
<video id="v" src="video.mp4" controls preload="metadata" data-presenter="baked" data-presenter-x="76" data-presenter-y="52" data-presenter-w="20" data-presenter-h="28"></video>
<p class="presenter-note">The lesson presenter is recorded in the video.</p>
</div>
<div id="chapters"></div>
<div id="quiz"></div>
<div id="status"></div>
<script>
"use strict";
var CFG=${cfg};
var DUR=${Math.round(durationSec)};
// --- SCORM 1.2 API discovery ---
function findAPI(w){var n=0;while(w&&n<500){if(w.API)return w.API;if(w.parent===w)break;w=w.parent;n++;}if(w.opener)return findAPI(w.opener);return null;}
var API=null,online=false;
try{API=findAPI(window);if(API&&API.LMSInitialize("")=="true"){online=true;API.LMSSetValue("cmi.core.lesson_status","incomplete");API.LMSCommit("");}}catch(e){}
function set(k,v){if(online)try{API.LMSSetValue(k,v);API.LMSCommit("");}catch(e){}}
function sessionTime(s){var h=Math.floor(s/3600),m=Math.floor(s%3600/60),ss=Math.floor(s%60);
return("0000"+h).slice(-4)+":"+("0"+m).slice(-2)+":"+("0"+ss).slice(-2);}
// --- chapter nav ---
var ch=document.getElementById("chapters"),v=document.getElementById("v");
CFG.chapters.forEach(function(c){var b=document.createElement("span");b.className="ch";
b.textContent=c.title;b.onclick=function(){v.currentTime=c.t;v.play();};ch.appendChild(b);});
// --- quiz ---
var answered={},total=CFG.quizzes.length;
var qroot=document.getElementById("quiz");
CFG.quizzes.forEach(function(qi){
var box=document.createElement("div");box.innerHTML="<h2>"+qi.q.question+"</h2>";
qi.q.options.forEach(function(o){var b=document.createElement("button");b.className="opt";
b.textContent=o.text;b.onclick=function(){if(answered[qi.name])return;answered[qi.name]=o.id;
[].forEach.call(box.querySelectorAll(".opt"),function(x){
if(x.textContent===qi.q.options.filter(function(y){return y.id===qi.q.correct;})[0].text){x.classList.add("ok");x.textContent="\\u2713 "+x.textContent;}else{x.classList.add("bad");}});
var e=document.createElement("div");e.className="exp";e.textContent=qi.q.explanation;box.appendChild(e);
var correct=Object.keys(answered).filter(function(k){return answered[k]===CFG.quizzes.filter(function(x){return x.name===k;})[0].q.correct;}).length;
var pct=Math.round(correct/total*100);set("cmi.core.score.raw",String(pct));set("cmi.core.score.min","0");set("cmi.core.score.max","100");
maybeFinish(pct);};
box.appendChild(b);});qroot.appendChild(box);});
var videoDone=false;
v.onended=function(){videoDone=true;maybeFinish(null);};
var allAnswered=function(){return Object.keys(answered).length>=total;};
function maybeFinish(pct){var st=document.getElementById("status");
if(videoDone&&allAnswered()){var s=pct===null?lastScore():pct;
set("cmi.core.score.raw",String(s));set("cmi.core.lesson_status",s>=CFG.passScore?"passed":"completed");
set("cmi.core.session_time",sessionTime(DUR));
if(online)API.LMSFinish("");st.textContent="Lesson completed — score "+s+"%";}}
function lastScore(){var c=0;Object.keys(answered).forEach(function(k){
if(answered[k]===CFG.quizzes.filter(function(x){return x.name===k;})[0].q.correct)c++;});
return total?Math.round(c/total*100):100;}
if(!online)document.getElementById("status").textContent="Preview mode — no LMS connected.";
</script></main></body></html>`;
}
