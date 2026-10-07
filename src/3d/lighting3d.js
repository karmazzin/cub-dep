(() => {
  const root = typeof window === 'undefined' ? self : window;
  const Game = root.CubDep || (root.CubDep = {});
  const CYCLE = 1020;
  // Snapshot-only sentinel; not a game block ID or saved world material.
  const UNLOADED = 65535;

  function daylight(seconds) {
    const t = ((Number(seconds) || 0) % CYCLE + CYCLE) % CYCLE;
    if (t < 600) return { phase: 'day', amount: 1 };
    if (t < 660) return { phase: 'sunset', amount: 1 - (t - 600) / 60 };
    if (t < 960) return { phase: 'night', amount: 0 };
    return { phase: 'dawn', amount: (t - 960) / 60 };
  }

  function advanceClock(state, dt) {
    if (!state || !state.worldMeta || !Number.isFinite(dt) || dt <= 0) return;
    state.worldMeta.dayTime = ((Number(state.worldMeta.dayTime) || 0) + dt) % CYCLE;
  }

  function radiusForBlock(id, B = Game.blocks.BLOCK) {
    if (id === B.TORCH) return 8;
    if (id === B.LANTERN) return 12;
    if (id === B.ACTIVE_STRANGE_PORTAL) return 3;
    if (id === B.LAVA || id === B.VOLCANIC_LAVA) return 6;
    if (id === B.GLOW_BERRIES) return 3;
    if (id === B.SMALL_GLOW_MUSHROOM || id === B.GLOW_MUSHROOM_CAP) return 2;
    return 0;
  }

  function tntRadius(tnt) {
    return Math.max(0, Number(tnt && tnt.radius) || 0) / 2;
  }

  function isTransparent(id, B) {
    return id === B.AIR || id === B.WATER || id === B.HOT_WATER || id === B.STEAM_WATER
      || id === B.LAVA || id === B.VOLCANIC_LAVA || id === B.ACTIVE_STRANGE_PORTAL
      || id === B.TORCH || id === B.LANTERN || id === B.GLOW_BERRIES || id === B.CAVE_VINE
      || id === B.SMALL_WHITE_MUSHROOM || id === B.SMALL_FLY_AGARIC || id === B.SMALL_GLOW_MUSHROOM
      || id === B.ALGAE || id === B.TALL_ALGAE || id === B.DRY_BUSH;
  }

  // A resumable solver also serves the no-Worker fallback. Every pass yields;
  // increasing a TNT radius never increases the allocated simulation volume.
  function* createField(input) {
    const { w, h, d, blocks, blockIds: B } = input;
    const count = w * h * d;
    const plane = w * d;
    const data = new Uint8Array(count * 4);
    const opaque = new Uint8Array(count);
    const seeds = [[], [], []];
    for (let y = 0; y < h; y++) {
      for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
        const i = x + w * z + plane * y;
        const id = blocks[i];
        opaque[i] = isTransparent(id, B) ? 0 : 1;
        const r = radiusForBlock(id, B);
        if (r) {
          const channel = id === B.ACTIVE_STRANGE_PORTAL || id === B.GLOW_BERRIES || id === B.SMALL_GLOW_MUSHROOM || id === B.GLOW_MUSHROOM_CAP ? 2 : 1;
          seeds[channel].push([i, r]);
        }
        data[i * 4 + 3] = id === UNLOADED ? 128 : opaque[i] * 255;
        if ((i & 2047) === 2047) yield;
      }
      yield;
    }
    if (!input.underground) {
      for (let z = 0; z < d; z++) {
        for (let x = 0; x < w; x++) {
          let open = true;
          for (let y = h - 1; y >= 0; y--) {
            const i = x + w * z + plane * y;
            if (blocks[i] === UNLOADED) continue;
            if (opaque[i]) open = false;
            if (open) data[i * 4] = 255;
          }
        }
        yield;
      }
      // Only the edge of the sky-lit region needs a propagation seed.
      for (let y = 0; y < h; y++) {
        for (let z = 1; z < d - 1; z++) for (let x = 1; x < w - 1; x++) {
          const i = x + w * z + plane * y;
          if (data[i * 4] !== 255) continue;
          if ((!opaque[i-1] && !data[(i-1)*4]) || (!opaque[i+1] && !data[(i+1)*4])
            || (!opaque[i-w] && !data[(i-w)*4]) || (!opaque[i+w] && !data[(i+w)*4])) seeds[0].push([i,8]);
        }
        yield;
      }
    }
    for (const source of input.sources || []) {
      const x=Math.floor(source.x), y=Math.floor(source.y), z=Math.floor(source.z);
      if (x>=0 && x<w && y>=0 && y<h && z>=0 && z<d && source.radius>0) seeds[1].push([x+w*z+plane*y,source.radius,Math.max(0, Number(source.initialDistance) || 0)]);
    }
    // Propagate each radius independently: a brighter nearby torch must not
    // erase a lantern's slower falloff. Each radius group relaxes shortest
    // distances with fixed-volume buffers reused across all radius groups.
    let queue = new Int32Array(Math.min(count + 1, 65536));
    const queued = new Uint8Array(Math.ceil(count / 8));
    let distance = new Uint8Array(count);
    for (let channel=0; channel<3; channel++) {
      const groups = new Map();
      let work = 0;
      for (const [i,r,initialDistance=0] of seeds[channel]) {
        if (!Number.isFinite(r) || r <= 0 || initialDistance >= r) continue;
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r).push([i,initialDistance]);
        if (++work % 2048 === 0) yield;
      }
      seeds[channel] = null;
      if (!groups.size) continue;
      for (const [radius, starts] of groups) {
        const needsFloat = radius > 255 || starts.some((source) => !Number.isInteger(source[1]));
        if (needsFloat && distance.BYTES_PER_ELEMENT === 1) distance = new Float32Array(count);
        distance.fill(distance.BYTES_PER_ELEMENT === 1 ? 255 : Infinity);
        yield;
        let head=0, tail=0;
        const push=(i)=> {
          const byte=i>>>3, bit=1<<(i&7);
          if (queued[byte]&bit) return;
          if ((tail+1)%queue.length === head) {
            const pending=queue.length-1;
            const grown=new Int32Array(Math.min(count+1, queue.length*2));
            const first=Math.min(pending, queue.length-head);
            grown.set(queue.subarray(head,head+first));
            if (first<pending) grown.set(queue.subarray(0,pending-first),first);
            queue=grown; head=0; tail=pending;
          }
          queue[tail]=i; tail=(tail+1)%queue.length; queued[byte]|=bit;
        };
        for (const [i,initialDistance] of starts) {
          if (initialDistance < distance[i]) {
            distance[i]=initialDistance;
            push(i);
          }
          if (++work % 2048 === 0) yield;
        }
        while (head !== tail) {
          const i=queue[head]; head=(head+1)%queue.length;
          queued[i>>>3]&=~(1<<(i&7));
          const steps=distance[i];
          // Rounding a maximum equals the maximum of rounded contributions.
          // Never round a path's distance or its incremental decay.
          const offset=i*4+channel;
          data[offset]=Math.max(data[offset], Math.round(255*(radius-steps)/radius));
          if (steps+1 < radius) {
            const x=i%w, z=Math.floor(i/w)%d, y=Math.floor(i/plane);
            const visit=(n)=> {
              if (opaque[n] || distance[n]<=steps+1) return;
              distance[n]=steps+1;
              push(n);
            };
            if(x>0)visit(i-1); if(x<w-1)visit(i+1);
            if(z>0)visit(i-w); if(z<d-1)visit(i+w);
            if(y>0)visit(i-plane); if(y<h-1)visit(i+plane);
          }
          if (++work % 2048 === 0) yield;
        }
      }
      yield;
    }
    return { w,h,d,data };
  }

  function sampleField(field,x,y,z) {
    if(!field || x<0 || y<0 || z<0 || x>=field.w || y>=field.h || z>=field.d) return {sky:0,warm:0,green:0,opaque:1,known:false};
    const i=(Math.floor(x)+field.w*(Math.floor(z)+field.d*Math.floor(y)))*4;
    return {sky:field.data[i]/255,warm:field.data[i+1]/255,green:field.data[i+2]/255,opaque:field.data[i+3]/255,known:field.data[i+3]!==128};
  }

  function* boundarySources(state,input,origin,sources) {
    const B=input.blockIds;
    let work=0;
    for(const source of sources) {
      const sx=source.x-origin.x, sz=source.z-origin.z;
      if(sx>=0 && sx<input.w && sz>=0 && sz<input.d)continue;
      const nearestX=Math.max(0,Math.min(input.w-1,sx)),nearestZ=Math.max(0,Math.min(input.d-1,sz));
      if(Math.hypot(sx-nearestX,sz-nearestZ)>=source.radius)continue;
      const faces=[];
      if(sx<0)faces.push({axis:'x',value:0,length:input.d});
      if(sx>=input.w)faces.push({axis:'x',value:input.w-1,length:input.d});
      if(sz<0)faces.push({axis:'z',value:0,length:input.w});
      if(sz>=input.d)faces.push({axis:'z',value:input.d-1,length:input.w});
      for(const face of faces)for(let y=0;y<input.h;y++)for(let u=0;u<face.length;u++) {
        const x=face.axis==='x'?face.value:u,z=face.axis==='z'?face.value:u;
        const wx=x+origin.x,wz=z+origin.z;
        const dx=source.x-wx,dy=source.y-y,dz=source.z-wz;
        const distance=Math.hypot(dx,dy,dz);
        if(distance>=source.radius)continue;
        let clear=true;
        const steps=Math.ceil(distance*3);
        for(let step=0;step<steps;step++) {
          const t=step/steps;
          const bx=Math.floor(wx+0.5+dx*t),by=Math.floor(y+0.5+dy*t),bz=Math.floor(wz+0.5+dz*t);
          if(bx===source.x && by===source.y && bz===source.z)break;
          if(!Game.world3d.isBlockChunkLoaded3D(state.world,bx,by,bz) || !isTransparent(Game.world3d.getBlock3D(state,bx,by,bz),B)){clear=false;break;}
        }
        if(clear)input.sources.push({x,y,z,radius:source.radius,initialDistance:distance});
        if(++work%16===0)yield;
      }
    }
  }

  let runtime=null;
  let sharedUniforms=null;
  function reset() {
    if(runtime && runtime.worker) runtime.worker.terminate();
    if(runtime && runtime.texture) runtime.texture.dispose();
    if(runtime && runtime.editTexture) runtime.editTexture.dispose();
    runtime=null;
  }

  // Batch edits into one immediate local solve before the next rendered frame.
  // Keep the override until a background snapshot containing those edits arrives.
  function blockChanged(state,x,y,z,previousId,id) {
    const r=runtime;
    if(!r || r.world!==state.world || r.disabled || state.world.suppressChunkModification) return;
    const B=Game.blocks.BLOCK;
    if(isTransparent(previousId,B)===isTransparent(id,B) && !radiusForBlock(previousId,B) && !radiusForBlock(id,B))return;
    const reach=Math.min(288,(Game.constants3d.getChunkRenderDistanceValue(state.worldMeta)+2)*32)/2+12;
    if(Math.abs(x-state.player.x)>reach || Math.abs(z-state.player.z)>reach)return;
    r.edits.set(`${x},${z}`,{x,z,revision:state.world.lightRevision || 0});
    r.editsDirty=true;
  }

  function updateEdits(state,THREE,r) {
    if(!r.editsDirty || !r.edits.size)return;
    r.editsDirty=false;
    const reach=Math.min(288,(Game.constants3d.getChunkRenderDistanceValue(state.worldMeta)+2)*32)/2+12;
    for(const [key,e] of r.edits)if(Math.abs(e.x-state.player.x)>reach || Math.abs(e.z-state.player.z)>reach)r.edits.delete(key);
    if(!r.edits.size){r.uniforms.cdEditReady.value=0;return;}
    let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
    for(const e of r.edits.values()) {
      minX=Math.min(minX,e.x);minZ=Math.min(minZ,e.z);
      maxX=Math.max(maxX,e.x);maxZ=Math.max(maxZ,e.z);
    }
    // Twelve cells of influence, plus twelve cells of source context. Full
    // height keeps skylight correct even when a roof is far above the player.
    const ox=minX-24,oz=minZ-24;
    const w=maxX-minX+49,d=maxZ-minZ+49,h=state.world.h;
    const blocks=new Uint16Array(w*h*d);blocks.fill(UNLOADED);
    for(let z=0;z<d;z++)for(let x=0;x<w;x++)for(let cy=0;cy<Math.ceil(h/16);cy++) {
      const wx=x+ox,wz=z+oz;
      const chunk=state.world.chunks.get(`${Math.floor(wx/16)},${cy},${Math.floor(wz/16)}`);
      if(!chunk)continue;
      const lx=((wx%16)+16)%16,lz=((wz%16)+16)%16;
      for(let ly=0;ly<16 && cy*16+ly<h;ly++)blocks[x+w*(z+d*(cy*16+ly))]=chunk.blocks[lx+16*(lz+16*ly)];
    }
    const input={w,h,d,blocks,blockIds:Game.blocks.BLOCK,underground:state.worldMeta.currentDimension==='underground',sources:[]};
    const sources=(state.world.activeDynamite || []).map(t=>({...t,radius:tntRadius(t)}));
    for(const t of sources)input.sources.push({x:t.x-ox,y:t.y,z:t.z-oz,radius:t.radius});
    const boundary=boundarySources(state,input,{x:ox,z:oz},sources);
    while(!boundary.next().done){}
    const solver=createField(input);let result;
    do{result=solver.next();}while(!result.done);
    r.editField=result.value;r.editOrigin={x:ox,z:oz};
    const tw=1024,th=Math.ceil(w*h*d/tw),data=new Uint8Array(tw*th*4);
    data.set(result.value.data);
    const texture=new THREE.DataTexture(data,tw,th);
    texture.magFilter=THREE.NearestFilter;texture.minFilter=THREE.NearestFilter;
    texture.generateMipmaps=false;texture.needsUpdate=true;
    if(r.editTexture)r.editTexture.dispose();r.editTexture=texture;
    r.uniforms.cdEditLight.value=texture;r.uniforms.cdEditReady.value=1;
    r.uniforms.cdEditOrigin.value.set(ox,0,oz);
    r.uniforms.cdEditSize.value.set(w,h,d);r.uniforms.cdEditAtlas.value.set(tw,th);
  }

  function createRuntime(state, THREE) {
    const empty=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);
    empty.needsUpdate=true;
    const r={edits:new Map(),editsDirty:false,editTexture:null,world:state.world,disabled:!!state.worldMeta.superOptimization || state.worldMeta.dynamicLightingEnabled===false,texture:empty,worker:null,busy:false,pending:null,lastJob:-Infinity,revision:-1,chunkCount:-1,origin:null,field:null,fallback:null};
    r.uniforms={cdEditLight:{value:empty},cdEditReady:{value:0},cdEditOrigin:{value:new THREE.Vector3()},cdEditSize:{value:new THREE.Vector3()},cdEditAtlas:{value:new THREE.Vector2()},cdLight:{value:empty},cdOrigin:{value:new THREE.Vector3()},cdSize:{value:new THREE.Vector3(1,1,1)},cdAtlas:{value:new THREE.Vector2(1,1)},cdDay:{value:0},cdHand:{value:new THREE.Vector4()},cdReady:{value:0},cdDynamic:{value:r.disabled?0:1},cdTnt:{value:Array.from({length:8},()=>new THREE.Vector4())},cdTntCount:{value:0}};
    if(sharedUniforms) {
      sharedUniforms.cdLight.value=empty; sharedUniforms.cdReady.value=0;
      sharedUniforms.cdEditReady.value=0;sharedUniforms.cdEditLight.value=empty;
      r.uniforms=sharedUniforms;
    } else sharedUniforms=r.uniforms;
    r.publish=(field,origin,revision=r.revision)=> {
      for(const [key,e] of r.edits)if(e.revision<=revision)r.edits.delete(key);
      if(!r.edits.size)r.uniforms.cdEditReady.value=0;
      // The flattened voxel array is already a valid rectangular texture.
      // Transfer it from the worker directly, without repacking on the UI thread.
      const tw=field.w*field.h*field.d>8388608?4096:2048, th=field.w*field.h*field.d/tw;
      const texture=new THREE.DataTexture(field.data,tw,th);
      texture.magFilter=THREE.NearestFilter; texture.minFilter=THREE.NearestFilter;
      texture.needsUpdate=true; texture.generateMipmaps=false;
      r.texture.dispose(); r.texture=texture; r.field=field; r.origin=origin;
      r.uniforms.cdLight.value=texture;
      r.uniforms.cdOrigin.value.set(origin.x,0,origin.z);
      r.uniforms.cdSize.value.set(field.w,field.h,field.d);
      r.uniforms.cdAtlas.value.set(tw,th);
      r.uniforms.cdReady.value=1;
      r.busy=false;
    };
    if(!r.disabled && typeof Worker!=='undefined') {
      try {
        r.worker=new Worker('./src/3d/lightingWorker3d.js');
        r.worker.onmessage=(event)=>{if(runtime===r)r.publish(event.data.field,event.data.origin);};
        r.worker.onerror=()=>{r.worker.terminate();r.worker=null;r.busy=false;r.revision=-1;};
      }catch(error){r.worker=null;}
    }
    return r;
  }

  function update(state,THREE) {
    if(!runtime || runtime.world!==state.world || runtime.disabled!==(!!state.worldMeta.superOptimization || state.worldMeta.dynamicLightingEnabled===false)){reset();runtime=createRuntime(state,THREE);}
    const r=runtime, now=performance.now();
    const underground=state.worldMeta.currentDimension==='underground';
    r.uniforms.cdDay.value=underground?0:daylight(state.worldMeta.dayTime).amount;
    r.uniforms.cdDynamic.value=r.disabled?0:1;
    if(r.disabled) {
      r.uniforms.cdHand.value.set(0,0,0,0);
      r.uniforms.cdTntCount.value=0;
      return r;
    }
    updateEdits(state,THREE,r);
    const p=state.player, slot=p.hotbar && p.hotbar[p.selectedHotbarIndex || 0];
    const held=slot && (slot.id===Game.blocks.BLOCK.TORCH || slot.id===Game.blocks.BLOCK.LANTERN) ? radiusForBlock(slot.id):0;
    r.uniforms.cdHand.value.set(p.x,p.y+(Game.constants3d.EYE_HEIGHT || 1.58),p.z,held);
    const active=(state.world.activeDynamite || []).slice().sort((a,b)=>(tntRadius(b)-Math.hypot(b.x-p.x,b.y-p.y,b.z-p.z))-(tntRadius(a)-Math.hypot(a.x-p.x,a.y-p.y,a.z-p.z)));
    r.uniforms.cdTntCount.value=Math.min(8,active.length);
    for(let i=0;i<8;i++) {
      const t=active[i];
      r.uniforms.cdTnt.value[i].set(t?t.x+0.5:0,t?t.y+0.5:0,t?t.z+0.5:0,t?tntRadius(t):0);
    }
    if(r.pending) {
      const deadline=now+2;
      do {
        const next=r.pending.iterator.next();
        if(next.done){
          const input=r.pending.input;r.pending=null;
          if(r.worker)r.worker.postMessage({input,origin:r.jobOrigin},[input.blocks.buffer]);
          else r.fallback=createField(input);
          break;
        }
      }while(performance.now()<deadline);
    }
    if(r.fallback) {
      const deadline=performance.now()+2;
      do { const next=r.fallback.next();if(next.done){r.fallback=null;r.publish(next.value,r.jobOrigin);break;} }while(performance.now()<deadline);
    }
    if(r.busy || now-r.lastJob<250) return r;
    const distance=Game.constants3d.getChunkRenderDistanceValue(state.worldMeta);
    const width=Math.min(288,(distance+2)*32);
    const ox=Math.floor(p.x/16)*16-width/2, oz=Math.floor(p.z/16)*16-width/2;
    const rev=state.world.lightRevision || 0;
    const tnt=(state.world.activeDynamite || []).map(t=>`${t.key}:${t.radius}`).join('|');
    if(r.revision===rev && r.chunkCount===state.world.chunks.size && r.lastX===ox && r.lastZ===oz && r.tnt===tnt && r.width===width && r.optimized===!!state.worldMeta.superOptimization) return r;
    r.lastJob=now;r.revision=rev;r.chunkCount=state.world.chunks.size;r.lastX=ox;r.lastZ=oz;r.tnt=tnt;r.width=width;r.optimized=!!state.worldMeta.superOptimization;r.busy=true;
    r.jobOrigin={x:ox,z:oz};
    const input={w:width,h:state.world.h,d:width,blocks:new Uint16Array(width*state.world.h*width),blockIds:Game.blocks.BLOCK,underground,sources:[]};
    // Unknown voxels block local light rays but must not act as a sky roof.
    input.blocks.fill(UNLOADED);
    for(const source of state.world.activeDynamite || []) input.sources.push({x:source.x-ox,y:source.y,z:source.z-oz,radius:tntRadius(source)});
    const iterator=(function*(){
      for(let cz=Math.floor(oz/16);cz<(oz+width)/16;cz++)for(let cx=Math.floor(ox/16);cx<(ox+width)/16;cx++) {
        for(let cy=0;cy<Math.ceil(state.world.h/16);cy++) {
          const chunk=state.world.chunks.get(`${cx},${cy},${cz}`);
          if(!chunk)continue;
          for(let ly=0;ly<16 && cy*16+ly<input.h;ly++)for(let lz=0;lz<16;lz++) {
            const z=cz*16+lz-oz,y=cy*16+ly;
            const dest=cx*16-ox+width*(z+width*y);
            const from=16*(lz+16*ly);
            input.blocks.set(chunk.blocks.subarray(from,from+16),dest);
          }
        }
        yield;
      }
      if(state.worldMeta.superOptimization)for(let i=0;i<input.blocks.length;i++) {
        input.blocks[i]=Game.world3d.getGameplayBlockId3D(state,input.blocks[i]);
        if(i%16384===0)yield;
      }
      yield* boundarySources(state,input,{x:ox,z:oz},(state.world.activeDynamite || []).map(source=>({...source,radius:tntRadius(source)})));
    })();
    r.pending={iterator,input};
    return r;
  }

  function attachMaterial(material, THREE) {
    if(!material || material.userData.cdLighting) return;
    material.userData.cdLighting=true;
    material.defaultAttributeValues={...material.defaultAttributeValues,cdSky:[0],cdEmit:[0]};
    const before=material.onBeforeCompile;
    material.onBeforeCompile=(shader,...args)=> {
      if(before)before.call(material,shader,...args);
      if(!runtime)return;
      Object.assign(shader.uniforms,runtime.uniforms);
      shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
        attribute float cdSky; attribute float cdEmit;
        varying vec3 cdPosition; varying vec3 cdNormal; varying float cdSkyValue; varying float cdEmission;
      `).replace('#include <project_vertex>',`#include <project_vertex>
        cdPosition=(modelMatrix*vec4(transformed,1.0)).xyz;
        cdNormal=normalize(mat3(modelMatrix)*normal);
        cdSkyValue=cdSky; cdEmission=cdEmit;
      `);
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        uniform sampler2D cdEditLight; uniform float cdEditReady;
        uniform vec3 cdEditOrigin; uniform vec3 cdEditSize; uniform vec2 cdEditAtlas;
        uniform sampler2D cdLight; uniform vec3 cdOrigin; uniform vec3 cdSize; uniform vec2 cdAtlas;
        uniform float cdDay; uniform float cdReady; uniform float cdDynamic; uniform vec4 cdHand;
        uniform vec4 cdTnt[8]; uniform int cdTntCount;
        varying vec3 cdPosition; varying vec3 cdNormal; varying float cdSkyValue; varying float cdEmission;
        vec4 cdSample(vec3 pos) {
          vec3 e=floor(pos-cdEditOrigin);
          if(cdEditReady>0.5 && e.x>=12.0 && e.z>=12.0 && e.x<cdEditSize.x-12.0 && e.z<cdEditSize.z-12.0 && e.y>=0.0 && e.y<cdEditSize.y) {
            float ei=e.x+cdEditSize.x*(e.z+cdEditSize.z*e.y);
            vec4 edited=texture2D(cdEditLight,(vec2(mod(ei,cdEditAtlas.x),floor(ei/cdEditAtlas.x))+0.5)/cdEditAtlas);
            if(edited.a>0.25 && edited.a<0.75)return vec4(cdSkyValue,0.0,0.0,1.0);
            return edited;
          }
          vec3 c=floor(pos-cdOrigin);
          if(cdReady<0.5 || any(lessThan(c,vec3(0.0))) || any(greaterThanEqual(c,cdSize))) return vec4(cdSkyValue,0.0,0.0,1.0);
          float index=c.x+cdSize.x*(c.z+cdSize.z*c.y);
          vec2 uv=vec2(mod(index,cdAtlas.x),floor(index/cdAtlas.x));
          vec4 value=texture2D(cdLight,(uv+0.5)/cdAtlas);
          // A mesh may arrive before its light snapshot. Retain its known
          // sky exposure instead of painting unloaded cells black.
          if(value.a>0.25 && value.a<0.75)return vec4(cdSkyValue,0.0,0.0,1.0);
          return value;
        }
        float cdExplosive(vec3 pos,vec4 source) {
          float dist=distance(pos,source.xyz);
          if(source.w<=0.0 || dist>=source.w)return 0.0;
          vec3 ray=source.xyz-pos;
          float steps=ceil(dist*2.0);
          if(steps>256.0)return 0.0;
          for(int j=1;j<=256;j++) {
            if(float(j)>=steps)break;
            vec3 point=pos+ray*(float(j)/steps);
            if(all(equal(floor(point),floor(source.xyz))))break;
            if(cdSample(point).a>0.5)return 0.0;
          }
          return 1.0-dist/source.w;
        }
        float cdHeld(vec3 pos) {
          float dist=distance(pos,cdHand.xyz);
          if(cdHand.w<=0.0 || dist>=cdHand.w) return 0.0;
          vec3 ray=cdHand.xyz-pos;
          // Sub-block steps prevent a thin wall leaking the held light.
          float steps=ceil(dist*2.0);
          for(int i=1;i<=24;i++) {
            if(float(i)>=steps)break;
            if(cdSample(pos+ray*(float(i)/steps)).a>0.5)return 0.0;
          }
          return 1.0-dist/cdHand.w;
        }
      `).replace(/#include <(?:opaque|output)_fragment>/, (outputChunk) => `
        if(cdDynamic>0.5) {
        vec3 cdPoint=cdPosition+normalize(cdNormal)*0.04;
        vec4 cdField=cdSample(cdPoint);
        float cdWarm=max(cdField.g,cdHeld(cdPoint));
        for(int i=0;i<8;i++) {
          if(i>=cdTntCount)break;
          cdWarm=max(cdWarm,cdExplosive(cdPoint,cdTnt[i]));
        }
        vec3 cdIllum=max(vec3(cdField.r*cdDay),max(vec3(1.0,0.70,0.36)*cdWarm,vec3(0.64,1.0,0.64)*cdField.b));
        cdIllum=max(cdIllum,vec3(cdEmission));
        outgoingLight=diffuseColor.rgb*cdIllum;
        } else {
          outgoingLight=diffuseColor.rgb;
        }
        ${outputChunk}
      `);
    };
    material.customProgramCacheKey=()=> 'cd-voxel-light-v5';
    material.needsUpdate=true;
  }

  Game.lighting3d={daylight,advanceClock,radiusForBlock,tntRadius,isTransparent,createField,sampleField,boundarySources,blockChanged,update,reset,attachMaterial};
})();
