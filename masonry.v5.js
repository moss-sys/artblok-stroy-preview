'use strict';
// A block is built in millimetres. Each unique block is shaded once per view,
// then reused across the rows, even in a long span. No GPU or network library.
const Masonry=(()=>{
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
  const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  const mix=(a,b,t)=>a+(b-a)*t;
  function seed(x,y){
    let h=Math.imul(x,1597334677)^Math.imul(y,3812015801);
    h=Math.imul(h^(h>>>16),2246822507);
    return ((h^(h>>>13))>>>0)/4294967295-.5;
  }
  function noise(x,y){
    const i=Math.floor(x),j=Math.floor(y),u=ease(x-i),v=ease(y-j);
    return mix(mix(seed(i,j),seed(i+1,j),u),mix(seed(i,j+1),seed(i+1,j+1),u),v);
  }
  // An orthogonal material atlas. A mip pyramid avoids grain flicker when a
  // block is only a few pixels high or a surface is viewed at a grazing angle.
  function material(image){
    const size=image?image.width:512,height=image?.height||size;
    const map=new Uint8Array(size*height);
    if(image){
      const src=image.data;
      for(let i=0;i<map.length;i++)map[i]=(src[i*4]+2*src[i*4+1]+src[i*4+2]+2)>>2;
    }else{
      // Keep geometry and all calculator functions available offline even if
      // decoding the material fails. The viewer identifies this preview.
      for(let i=0;i<map.length;i++)map[i]=183+seed(i%size,i>>9)*29;
    }
    const levels=[{data:map,w:size,h:height}];
    while(levels.length<4){
      const {data,w,h}=levels[levels.length-1],n=w>>1,m=h>>1,small=new Uint8Array(n*m);
      for(let y=0;y<m;y++)for(let x=0;x<n;x++){
        const i=2*(x+y*w);
        small[y*n+x]=(data[i]+data[i+1]+data[i+w]+data[i+w+1]+2)>>2;
      }
      levels.push({data:small,w:n,h:m});
    }
    return {levels,size,height,fallback:!image};
  }
  function texel(layer,u,v){
    const w=layer.w,d=layer.data;
    u=clamp(u,0,w-1.001);v=clamp(v,0,layer.h-1.001);
    const x=u|0,y=v|0,t=u-x,s=v-y,i=y*w+x;
    return mix(mix(d[i],d[i+1],t),mix(d[i+w],d[i+w+1],t),s);
  }
  const rect=(a,b,x=0)=>[[x-a,b],[x+a,b],[x+a,-b],[x-a,-b]];
  function model(p,id,mat){
    const {w,d,h}=p,a=w/2,b=d/2;
    const verts=[],triangles=[];
    const stride=9;
    const {size}=mat,pad=13,unit=size/2-2*pad;
    const oct=id===5,wall=p.span,split=id===4,rock=id===1||id===7;
    // [x,y,z,ambient,texture x,texture y] followed by the unit surface normal.
    const add=(q,nx,ny,nz)=>{
      const inv=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
      const idx=verts.length/stride;
      verts.push(q[0],q[1],q[2],q[3],q[4],q[5],nx*inv,ny*inv,nz*inv);
      return idx;
    };
    function point(x,y,z,ao,u,v,tile=0){
      // A negative U selects the second, rectangular map for split faces.
      if(tile===4&&mat.chips)return [x,y,z,ao,-(8+u*(mat.chips.size-16)),8+v*(mat.chips.height-16)];
      return [x,y,z,ao,pad+(tile&1)*size/2+u*unit,pad+(tile>>1)*size/2+v*unit];
    }
    function plane(corners,nx,ny,nz){
      const list=corners.map(v=>add(v,nx,ny,nz));
      for(let i=2;i<list.length;i++)triangles.push(list[0],list[i-1],list[i]);
    }
    // Parametric panels have shared vertex normals. Faces are never shaded
    // using the brightness of a single pixel or a constant per triangle.
    function panel(U,V,sample){
      const width=U.length,rows=V.length,start=verts.length/stride;
      const pts=[];
      for(const v of V)for(const u of U)pts.push(sample(u,v));
      for(let j=0;j<rows;j++)for(let i=0;i<width;i++){
        const k=j*width+i,pt=pts[k];
        const left=pts[i?k-1:k],right=pts[i+1<width?k+1:k];
        const low=pts[j?k-width:k],high=pts[j+1<rows?k+width:k];
        const dx=right[0]-left[0],dy=right[1]-left[1],dz=right[2]-left[2];
        const ex=high[0]-low[0],ey=high[1]-low[1],ez=high[2]-low[2];
        add(pt,dy*ez-dz*ey,dz*ex-dx*ez,dx*ey-dy*ex);
        if(i&&j){
          const n=start+k;
          triangles.push(n-width-1,n-width,n,n-width-1,n,n-1);
        }
      }
      return pts.slice(-width);
    }
    function top(x,z,y=h,ao=1){
      return point(x,y,z,ao,x/w+.5,z/d+.5);
    }
    function cap(){
      const ridge=h*.26;
      const levels=[[0,2.4,.74],[1.5,.6,.87],[3,0,1],[ridge-2,0,1],[ridge,1.3,1.04]];
      for(let i=0;i<4;i++){
        const ring=(inset)=>rect(a-inset,b-inset);
        panel([0,1],levels,(u,[y,inset,ao])=>{
          const [x,z]=ring(inset)[(i+u)%4];
          return point(x,y,z,ao,.025+.95*u,.8-y/w);
        });
        const r=ring(1.3),A=r[i],B=r[(i+1)%4];
        plane([top(...A,ridge),top(...B,ridge),top(0,0)],(A[0]+B[0])*(h-ridge)/(w*a),1,(A[1]+B[1])*(h-ridge)/(d*b));
      }
    }
    // The top and the cavity share a perimeter. The long Skala has a single
    // rectangular core and two notched ends (product photo 6871646).
    function rim(outline){
      const half=[185,180,132,190,195,190,190,180,116][id]/2;
      const halfDepth=id===7?47.5:half;
      const count=id===8?2:1;
      for(let n=0;n<count;n++){
        const center=(n+.5)*w/count-a,inner=rect(half,halfDepth,center);
        const dx=w/count/2;
        const outside=outline.filter(([x])=>count===1||(n===0?x<=.001:x>=-.001));
        // Split each segment at the core diagonals so every quad ends
        // on a single side of the square opening, even on the octagon.
        const projectInner=([x,z])=>{
          const u=(x-center)/dx,v=z/b,r=Math.max(Math.abs(u),Math.abs(v))||1;
          return top(center+half*u/r,halfDepth*v/r,h,.96);
        };
        for(let i=0;i<outside.length;i++){
          const A=outside[i],B=outside[(i+1)%outside.length];
          const points=[A];
          for(const sign of [-1,1]){
            const u=(A[0]-center)/dx-sign*A[1]/b;
            const v=(B[0]-center)/dx-sign*B[1]/b;
            if(u*v<0){
              const t=u/(u-v);
              points.push([mix(A[0],B[0],t),mix(A[1],B[1],t)]);
            }
          }
          points.push(B);
          if(points.length>2)points.sort((a,b)=>Math.hypot(a[0]-A[0],a[1]-A[1])-Math.hypot(b[0]-A[0],b[1]-A[1]));
          for(let k=1;k<points.length;k++){
            const l=points[k-1],r=points[k];
            plane([top(...l),top(...r),projectInner(r),projectInner(l)],0,1,0);
          }
        }
        for(let i=0;i<4;i++){
          const profile=[[0,0,.24],[h*.33,0,.31],[h*.66,0,.49],[h*.94,0,.67],[h-2,0,.73],[h,1.4,.91]];
          panel([0,1],profile,(u,[y,t,ao])=>{
            const [x,z]=rect(half+t,halfDepth+t,center)[(i+1-u)%4];
            return point(x,y,z,ao,.1+.8*u,.98-y/h*.96);
          });
        }
        // A softly shaded floor, recessed all the way to the base of the unit.
        plane(inner.map(([x,z])=>top(x,z,0,.2)),0,1,0);
      }
    }
    const evenly=(n,length=1)=>Array.from({length:n+1},(_,i)=>length*i/n);
    const coords=(L,spacing,features=[])=>{
      const sorted=evenly(Math.ceil(L/spacing),L).filter(t=>features.every(v=>Math.abs(v-t)>1));
      return [...new Set([0,...features.filter(v=>v>0&&v<L),...sorted,L])].sort((a,b)=>a-b);
    };
    const radius=oct?43:split?16:rock?13:10.5;
    const outline=[];
    function faceXYZ(f,q,y,inset){
      const x=a-inset,z=b-inset;
      switch(f){
        case 0:return [q,y,z];
        case 1:return [x,y,-q];
        case 2:return [-q,y,-z];
        default:return [-x,y,q];
      }
    }
    function cornerXYZ(f,t,y,inset){
      const arm=radius-inset;
      const u=oct?t:Math.sin(t*Math.PI/2),v=oct?1-t:Math.cos(t*Math.PI/2);
      const x=a-radius,z=b-radius;
      switch(f){
        case 0:return [x+arm*u,y,z+arm*v];
        case 1:return [x+arm*v,y,-z-arm*u];
        case 2:return [-x-arm*u,y,-z-arm*v];
        default:return [-x-arm*v,y,z+arm*u];
      }
    }
    const remember=points=>{for(const pt of points)outline.push([pt[0],pt[2]])};
    // Joint placement follows the four staggered courses of the concrete moulds.
    function bricks(){
      const rows=split?2:4,course=h/rows;
      const deep=oct?7.3:id===2?6.6:8;
      const bevel=oct?7.4:id===2?8.8:10.4;
      for(let k=0;k<rows;k++)for(let f=0;f<4;f++){
        const L=(f%2?d:w)-2*radius;
        const even=(k+f)%2===0;
        const joints=(wall&&f%2?[]:id===0||id===8?(even?[.5]:[.25,.75]):[even ? 0.72:.28]).map(t=>t*L);
        const edges=[.85,2,3.8,5.2,7.1,9.3,12,16,21].filter(t=>t<course*.49);
        const Y=coords(course,split?3:12,[...edges,...edges.map(t=>course-t)]);
        const X=coords(L,split?3:14,[L/2,...joints.flatMap(c=>[c,...edges.map(t=>c-t),...edges.map(t=>c+t)])]);
        function edge(t){
          const p=clamp((t-.8)/(bevel-.8));
          return oct?mix(p,ease(p),.22):ease(Math.pow(p,.84));
        }
        function brick(t,y,corner=false){
          const end=wall&&f%2;
          const v=y/course,alt=(k+v)/rows;
          const z=Math.min(t,L-t),fade=ease(z/20)*ease(Math.min(y,course-y)/11);
          const joint=corner?Infinity:Math.min(...joints.map(c=>Math.abs(t-c)));
          const twist=corner?0:noise(f*24+t*.038,y*.031+k)*fade;
          const form=edge(Math.min(y,course-y))*edge(joint+twist*.94);
          let offset=deep*(1-form),tone=.735+.265*form;
          if(!corner){
            const soft=noise(t/19+f,y/22+k*12);
            const variation=(.62*soft+.24*noise(t/6+f,y/8))*fade*form;
            offset+=variation;
            tone+=.032*soft*fade;
            if(split){
              const plate=noise(t/49+k*6,y/42+f*10);
              const crack=Math.abs(noise(t/26+f,alt*10+k)*2);
              const chip=(4*plate+2*crack+.62*noise(t/7,alt*25)+.54*noise(t/3,y/4));
              offset+=chip*fade;
              tone-=Math.max(0,chip)*.022*fade;
            }
            if(end){
              // A recessed key between the two shoulders of the end face.
              const key=ease((L*.31-Math.abs(t-L/2))/10);
              offset=mix(offset,10*key+deep*(1-edge(Math.min(alt*h,(1-alt)*h))),ease(z/16));
              tone=mix(tone,1-.16*key,ease(z/16));
            }
          }
          const uv=corner?(.01+(oct ? 0.24:.07)*t):.071+.86*t/L;
          const xyz=corner?cornerXYZ(f,t,k*course+y,offset):faceXYZ(f,t-L/2,k*course+y,offset);
          if(split&&mat.chips){
            const cut=joints[0],along=even?(t<cut?t/cut:1-(t-cut)/cut):(t<cut?1-(cut-t)/(L-cut):(L-t)/(L-cut));
            const u=corner ? 0.18+.066*t:clamp(along*.98);
            return point(...xyz,tone*.99,f%2?1-u:u,clamp(1-v+.029*twist),4);
          }
          return point(...xyz,tone,f%2?1-uv:uv,.985-alt*.97);
        }
        const body=panel(X,Y,brick);
        const turn=panel(evenly(oct?2:7),Y,(u,y)=>brick(u,y,true));
        if(k===rows-1){remember(body);remember(turn)}
      }
    }
    // Each face uses a measured profile all the way to its neighbours.
    // The corner is their shared, moving intersection, not an extra vertical
    // fillet. Only a narrow easing of the edge remains from casting.
    function relief(){
      const atlas=mat.relief?.levels;
      const yf=rock?2.45:2.9;
      const extra=rock?[]:[97,201].flatMap(y=>[-10,-6,-3,0,3,6,10].map(v=>y+v));
      const Y=coords(h,yf,[1.1,3,5.4,h-5.4,h-3,h-1.1,...extra]);
      const len=f=>f%2?d:w;
      const bevel=rock?2.8:5.7;
      const half=atlas?atlas[0].w/2:0;
      const sides=[];
      const dirs=[[0,-1],[.71,-.71],[1,0],[.71,.71],[0,1],[-.71,.71],[-1,0],[-.71,-.71]];
      // Local horizons soften the shadows inside the eye sockets, between
      // cobbles and under rock shelves. Evaluate once, before any rotation.
      function occlusion(x,y,value,scale,left,top){
        const area=atlas[1],u=(x+.5)/2-.5,v=(y+.5)/2-.5;
        const du=half/(2*w),dv=half/(2*h);
        const loX=left/2,loY=top/2,hiX=loX+half/2-1,hiY=loY+half/2-1;
        let sum=0;
        for(let i=0;i<8;i++){
          const dx=du*dirs[i][0],dy=dv*dirs[i][1];
          let slope=0;
          for(let r=5;r<46;r*=2){
            const a=u+dx*r,b=v+dy*r;
            if(a<loX||a>hiX||b<loY||b>hiY)break;
            slope=Math.max(slope,(texel(area,a,b)-value)/(scale*(r+2)));
          }
          sum+=(i===0?1.7:i===1||i===7?1.35:1)*slope/Math.sqrt(1+slope*slope);
        }
        return sum*.057;
      }
      // Sample displacement and local occlusion. All illumination comes from
      // the surface normals. The material itself carries just concrete grain.
      function sample(f,t,y){
        const edge=Math.min(t,len(f)-t),rim=Math.min(y,h-y);
        const round=bevel-Math.sqrt(bevel*bevel-.5*Math.max(0,bevel-edge)**2);
        const seam=1-ease(rim/(rock?3.7:5.1));
        let z=0,dark=0;
        if(wall&&f%2){
          const q=Math.abs(t-d/2);
          const notch=ease((52-q)/14);
          z=-32*notch-.55+.45*noise(t/20,y/35);
          dark=.145*notch+.092*(1-ease(Math.abs(q-40)/8));
        }else if(atlas){
          const lion=id===6&&f===0;
          const tile=rock?(wall?1:f===0?0:f===2?5:4):lion?3:2;
          const u=t/len(f),v=1-y/h;
          const reverse=wall?f===2:rock?f===3:f===2;
          const sx=(tile&1)*half+(reverse?1-u:u)*(half-1);
          const sy=(tile>>1)*half+v*(half-1);
          const factor=lion?3.5:11;
          const value=texel(atlas[0],sx,sy);
          const fine=texel(atlas[1],(sx+.5)/2-.5,(sy+.5)/2-.5);
          z=(value*.72+fine*.28)/factor-18;
          if(!rock)z=mix(-4,z,ease(rim/5));
          const low=texel(atlas[3],(sx+.5)/8-.5,(sy+.5)/8-.5);
          const shade=clamp((low-value)/factor*.025,0,.19);
          const shadeAll=occlusion(sx,sy,value,factor,(tile&1)*half,(tile>>1)*half);
          dark=Math.min(.52,.004*Math.max(0,-z)+shadeAll+.47*shade*ease(edge/7)*ease(rim/6));
        }else{
          // Preserve silhouette and openings if the optional depth data
          // is missing. The viewer marks this as a simplified model.
          z=-4+3*noise(t/38,y/21);
        }
        const drop=round-z+(rock?1.15:2.25)*seam;
        return [drop,1-dark-.094*seam];
      }
      for(let f=0;f<4;f++){
        const L=len(f),prev=(f+3)%4,next=(f+1)%4;
        const end=wall&&f%2;
        const shoulders=end?[42,43.5,46,49,52,55,57,59]:[];
        const cuts=[1.5,3.4,5.5,9,...shoulders];
        const X=coords(L,end?8:id===6&&f===0?1.8:rock?3.15:3.3,
          [L/2,...cuts,...cuts.map(x=>L-x)]);
        const start=verts.length/stride;
        let left,right;
        remember(panel(X,Y,(t,y)=>{
          if(t===0){
            left=sample(prev,len(prev),y)[0];
            right=sample(next,0,y)[0];
          }
          const [drop,tone]=sample(f,t,y);
          const q=t-L/2+left*(1-ease(t/43))-right*(1-ease((L-t)/43));
          const u=.028+t/L*.944,v=.025+(1-y/h)*.95;
          return point(...faceXYZ(f,q,y,drop),tone,f%2?1-u:u,v);
        }));
        sides.push({start,n:X.length,rows:Y.length});
      }
      // Equalise normals exactly at each common edge. Both sides still keep
      // their own UVs so the grain never stretches over a tight bend.
      for(let f=0;f<4;f++){
        const a=sides[f],b=sides[(f+1)%4];
        for(let i=0;i<Y.length;i++){
          const l=(a.start+(i+1)*a.n-1)*stride,r=(b.start+i*b.n)*stride;
          for(const j of [3,6,7,8])verts[l+j]=verts[r+j]=.5*(verts[l+j]+verts[r+j]);
        }
      }
      return sides;
    }
    let shellCount=0,sides=null;
    if(id===9)cap();
    else{
      if(rock||id===3||id===6){
        sides=relief();
        shellCount=triangles.length;
      }else bricks();
      rim(outline);
    }
    return {verts:new Float32Array(verts),triangles:new Uint32Array(triangles),sides,shellCount,w,h,d,id,mat};
  }
  // Keep the full rim and shared corner curves watertight when reducing the
  // interior grids for pointer motion. Reuse the sampled heights and normals.
  function motionMesh(mesh){
    const {verts:src,triangles:indices,sides}=mesh,V=[],T=[];
    function copy(i){
      for(let j=0;j<9;j++)V.push(src[9*i+j]);
      return V.length/9-1;
    }
    const step=2;
    const samples=(length,stride)=>{
      const s=[0];
      for(let i=2;i<length-2;i+=stride)s.push(i);
      s.push(length-1);
      return s;
    };
    for(const {start,n,rows} of sides){
      const x=samples(n,step),y=samples(rows,step);
      let prev;
      for(const row of y){
        const edge=row===rows-1;
        const cols=edge?Array.from({length:n},(_,i)=>i):x;
        const cur=cols.map(j=>copy(start+row*n+j));
        if(prev){
          for(let i=1;i<x.length;i++){
            const a=edge?x[i-1]:i-1,b=edge?x[i]:i;
            T.push(prev[i-1],prev[i],cur[b]);
            for(let k=b;k>a;k--)T.push(prev[i-1],cur[k],cur[k-1]);
          }
        }
        prev=cur;
      }
    }
    const shellCount=T.length;
    const last=sides[3],rimStart=last.start+last.n*last.rows;
    const offset=V.length/9-rimStart;
    for(let i=rimStart;i<src.length/9;i++)copy(i);
    for(let t=mesh.shellCount;t<indices.length;t++)T.push(indices[t]+offset);
    return {...mesh,verts:new Float32Array(V),triangles:new Uint32Array(T),shellCount,sides:null};
  }
  function project(yaw,tilt){
    const c=Math.cos(yaw),s=Math.sin(yaw),v=Math.sin(tilt),u=Math.cos(tilt);
    return (x,y,z)=>[c*x-s*z,-y*u+(s*x+c*z)*v,y*v+(s*x+c*z)*u];
  }
  function render(m,yaw,tilt,density,moving=false){
    if(moving&&m.sides){
      if(!m.motion)m.motion=motionMesh(m);
      m=m.motion;
    }
    const {verts,triangles,mat,w,h,d,id}=m,levels=mat.levels;
    const relief=m.shellCount>0;
    const center=mat.size*.25,grain=(center-13)/224;
    const c=Math.cos(yaw),s=Math.sin(yaw),sy=Math.sin(tilt),cy=Math.cos(tilt);
    const reachX=Math.abs(c)*w+Math.abs(s)*d+(id===6?124*Math.abs(s):0)+12;
    const reachZ=Math.abs(s)*w+Math.abs(c)*d+(id===6?124*Math.abs(c):0)+12;
    const scale=Math.min(density,1540/Math.max(reachX,cy*h+sy*reachZ));
    const width=2*Math.ceil(reachX*.5*scale+1);
    const height=2*Math.ceil((cy*h+sy*reachZ)*.5*scale+1);
    const pixels=new Uint8ClampedArray(width*height*4);
    const depth=new Float32Array(width*height).fill(-Infinity);
    const a=new Float32Array(verts.length/9*6);
    for(let i=0,k=0;i<verts.length;i+=9,k+=6){
      const x=verts[i],y=verts[i+1]-h/2,z=verts[i+2];
      const front=s*x+c*z;
      a[k]=(c*x-s*z)*scale+width/2;
      a[k+1]=(sy*front-cy*y)*scale+height/2;
      a[k+2]=sy*y+cy*front;
      const nx=c*verts[i+6]-s*verts[i+8],ny=verts[i+7],nz=s*verts[i+6]+c*verts[i+8];
      const key=-.61*nx+.83*ny+.46*nz;
      const light=relief ? .59+.128*nz+.105*ny+.47*(key+Math.sqrt(key*key+.045))*.5:
        .69+.115*nz+.09*ny+.38*(key+Math.sqrt(key*key+.07))*.5;
      a[k+3]=clamp(light,.47,1.16)*verts[i+3];
      a[k+4]=verts[i+4];a[k+5]=verts[i+5];
    }
    for(let t=0;t<triangles.length;t+=3){
      const i=triangles[t]*6,j=triangles[t+1]*6,k=triangles[t+2]*6;
      const x=a[i],y=a[i+1],z=a[i+2];
      const bx=a[j]-x,by=a[j+1]-y,bz=a[j+2]-z,cx=a[k]-x,cy=a[k+1]-y,cz=a[k+2]-z;
      const det=bx*cy-cx*by;
      const shell=t<m.shellCount;
      if(Math.abs(det)<.00001||(shell&&det>0))continue;
      const left=Math.max(0,Math.floor(x+Math.min(0,bx,cx))),right=Math.min(width,Math.ceil(x+Math.max(0,bx,cx)));
      const top=Math.max(0,Math.floor(y+Math.min(0,by,cy))),bottom=Math.min(height,Math.ceil(y+Math.max(0,by,cy)));
      const ua=a[i+4],va=a[i+5],ub=a[j+4]-ua,vb=a[j+5]-va,uc=a[k+4]-ua,vc=a[k+5]-va;
      let area=Math.abs((ub*vc-uc*vb)/det);
      // On a steep step (the mane, the nose or the end recess) a normal
      // flat UV would stretch a single pore into a streak. Blend the same
      // concrete grain in the three perpendicular planes of the casting.
      let ax,ay,az,ux,uy,uz,vx,vy,vz,wx,wy,wz;
      const textured=shell&&!moving;
      if(textured){
        const A=triangles[t]*9,B=triangles[t+1]*9,C=triangles[t+2]*9;
        ax=center+verts[A]*grain;ay=center+(h/2-verts[A+1])*grain;az=center+verts[A+2]*grain;
        ux=(verts[B]-verts[A])*grain;uy=(verts[A+1]-verts[B+1])*grain;uz=(verts[B+2]-verts[A+2])*grain;
        vx=(verts[C]-verts[A])*grain;vy=(verts[A+1]-verts[C+1])*grain;vz=(verts[C+2]-verts[A+2])*grain;
        wx=(verts[A+6]+verts[B+6]+verts[C+6])**4;
        wy=(verts[A+7]+verts[B+7]+verts[C+7])**4;
        wz=(verts[A+8]+verts[B+8]+verts[C+8])**4;
        if(wx+wy+wz<1e-8)wz=1;
        const inv=1/(wx+wy+wz);
        wx*=inv;wy*=inv;wz*=inv;
        area=(wx*Math.abs(uy*vz-uz*vy)+wy*Math.abs(uz*vx-ux*vz)+wz*Math.abs(ux*vy-uy*vx))/Math.abs(det);
      }
      const lod=Math.min(levels.length-1,area<3?0:area<12?1:area<48?2:3);
      const tex=ua<0?mat.chips.levels[lod]:levels[lod],shrink=1/(1<<lod);
      const ba=a[i+3],bb=a[j+3]-ba,bc=a[k+3]-ba;
      const db=cy/det,dc=-by/det;
      for(let py=top;py<bottom;py++){
        let b=((left+.5-x)*cy-(py+.5-y)*cx)/det;
        let r=((py+.5-y)*bx-(left+.5-x)*by)/det;
        for(let px=left;px<right;px++,b+=db,r+=dc){
          if(b+r>1.00001||b<-.00001||r<-.00001)continue;
          const addr=py*width+px,distance=z+b*bz+r*cz;
          if(depth[addr]>distance)continue;
          depth[addr]=distance;
          let value;
          if(textured){
            const tx=(ax+b*ux+r*vx+.5)*shrink-.5,ty=(ay+b*uy+r*vy+.5)*shrink-.5,tz=(az+b*uz+r*vz+.5)*shrink-.5;
            value=wx>.985?texel(tex,tz,ty):wy>.985?texel(tex,tx,tz):wz>.985?texel(tex,tx,ty):
              wx*texel(tex,tz,ty)+wy*texel(tex,tx,tz)+wz*texel(tex,tx,ty);
            value=184+.84*(Math.max(121,value)-184);
          }else{
            const tu=(Math.abs(ua+b*ub+r*uc)+.5)*shrink-.5,tv=(va+b*vb+r*vc+.5)*shrink-.5;
            value=texel(tex,tu,tv);
            if(shell)value=184+.7*(Math.max(136,value)-184);
          }
          const l=(ba+b*bb+r*bc)*(value*.98+6);
          const o=addr*4;
          pixels[o]=l*1.034;pixels[o+1]=l*1.005;pixels[o+2]=l*.968;pixels[o+3]=255;
        }
      }
    }
    return {width,height,pixels,scale};
  }
  return {model,render,project,material};
})();
if(typeof module!=='undefined')module.exports=Masonry;
