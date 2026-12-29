import { useEffect, useRef, useState } from 'react';
import { islandView } from '../gameplay/diorama.js';
import { useI18n } from '../i18n/Language.jsx';

const styles={dusk:'暮光',tide:'碧海',frost:'霜夜'};
const moves={still:'固定',glide:'环绕运镜',follow:'事件跟拍'};
const events={start:'起点',switch:'换相',gem:'水晶',hurt:'受击',win:'挑战完成',loss:'途中阵亡'};

export function CameraControls({view,onChange,disabled}) {
  const tr=useI18n();
  const camera=islandView(view);
  const set=patch=>onChange({...camera,...patch});
  return <fieldset className="room-camera" disabled={disabled}>
    <div className="room-controls">
      <strong>{tr('场景视角')}</strong>
      <button type="button" aria-pressed={!camera} onClick={()=>onChange({sky:'flat'})}>2D</button>
      <button type="button" aria-pressed={!!camera} onClick={()=>{if(!camera) set({sky:'dusk'});}}>3D</button>
      {camera && <div className="room-swatches">
        {Object.entries(styles).map(([key,label])=><button key={key} type="button" title={tr(label)}
          aria-label={tr(label)} data-sky={key} aria-pressed={camera.sky===key} onClick={()=>set({sky:key})}/>)}
      </div>}
    </div>
    {camera && <div className="room-lens">
      {['yaw','pitch'].map(key=><label key={key}>
        <span>{tr(key==='yaw'?'旋转角':'俯视角')} <output>{camera[key]}°</output></span>
        <input type="range" min={key==='yaw'?-32:32} max={key==='yaw'?32:60} value={camera[key]}
          onChange={e=>set({[key]:Number(e.target.value)})}/>
      </label>)}
      <label><span>{tr('回放镜头')}</span>
        <select value={camera.move} onChange={e=>set({move:e.target.value})}>
          {Object.entries(moves).map(([key,label])=><option key={key} value={key}>{tr(label)}</option>)}
        </select>
      </label>
    </div>}
  </fieldset>;
}

export function RoomTimeline({guide,frame,jump,disabled}) {
  const tr=useI18n();
  if (!guide.beats?.length || !guide.frames) return null;
  const index=guide.beats.findLastIndex(b=>b.frame<=frame);
  const current=guide.beats[index];
  const title=b=>tr('房间 {n}',{n:b.room})+' · '+tr(events[b.event])+' · '+(b.frame/60).toFixed(1)+'s';
  return <div className="room-cuts">
    <div>{title(current)}</div>
    <div className="room-markers">
      {guide.beats.map((b,i)=><button key={i} type="button" disabled={disabled}
        data-event={b.event} aria-current={index===i} style={{left:b.frame/guide.frames*100+'%'}}
        title={title(b)} aria-label={title(b)} onClick={()=>jump(b.frame)}/>)}
    </div>
    <button type="button" disabled={disabled || !index} aria-label={tr('上一事件')} onClick={()=>jump(guide.beats[index-1].frame)}>‹</button>
    <button type="button" disabled={disabled || index===guide.beats.length-1} aria-label={tr('下一事件')} onClick={()=>jump(guide.beats[index+1].frame)}>›</button>
  </div>;
}

function videoType() {
  if (!globalThis.MediaRecorder?.isTypeSupported || !globalThis.HTMLCanvasElement?.prototype.captureStream) return null;
  return ['video/mp4;codecs=avc1.42E01F','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm']
    .find(mime=>MediaRecorder.isTypeSupported(mime));
}

// Only the game canvas is recorded. The timeline, chat and microphone are
// outside this stream. Stop tracks on cancel, tab switch and unmount.
export function useRoomCapture(canvas,limit,draw) {
  const type=videoType();
  const [recording,setRecording]=useState(false);
  const [clip,setClip]=useState(null);
  const [error,setError]=useState(false);
  const current=useRef(null);
  useEffect(()=>()=>{
    current.current?.cancel();
  },[]);
  useEffect(()=>()=>{if(clip) URL.revokeObjectURL(clip.url);},[clip]);

  function start() {
    if (!type || current.current || document.hidden) return;
    const node=canvas.current;
    setError(false); setClip(null);
    let stream,recorder,raf,started,finished=false;
    const chunks=[];
    function stopTracks() {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange',hidden);
      if (recorder && recorder.state!=='inactive') recorder.stop();
      stream?.getTracks().forEach(track=>track.stop());
    }
    function cancel(failed=false) {
      if (recorder) recorder.onstop=recorder.ondataavailable=recorder.onerror=null;
      stopTracks();
      current.current=null;
      setRecording(false); setError(failed);
    }
    function hidden() { if(document.hidden) cancel(true); }
    try {
      draw(0);
      stream=node.captureStream(30);
      recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:5200000});
      recorder.ondataavailable=e=>{if(e.data?.size) chunks.push(e.data);};
      recorder.onerror=()=>cancel(true);
      recorder.onstop=()=>{
        if (!finished || !chunks.length) return cancel(true);
        stopTracks();
        const mime=type.split(';')[0];
        const url=URL.createObjectURL(new Blob(chunks,{type:mime}));
        current.current=null;
        setRecording(false);
        setClip({url,name:'GenPlay-Ruins.'+mime.split('/')[1]});
      };
      function tick(now) {
        started??=now;
        const elapsed=(now-started)*.06;
        const frame=Math.min(limit,Math.floor(elapsed));
        try { draw(frame); } catch { cancel(true);return; }
        // Give the final score a short hold before flushing the encoder.
        if (elapsed>=limit+42) { finished=true;recorder.stop(); }
        else raf=requestAnimationFrame(tick);
      }
      current.current={cancel};
      document.addEventListener('visibilitychange',hidden);
      recorder.start();
      setRecording(true);
      raf=requestAnimationFrame(tick);
    } catch { cancel(true); }
  }
  return {recording,clip,error,clear:()=>setClip(null),supported:!!type,start,cancel:()=>current.current?.cancel()};
}
