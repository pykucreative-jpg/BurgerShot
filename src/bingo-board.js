import {readFile} from 'node:fs/promises';
import jpeg from 'jpeg-js';

const boardPath=new URL('../public/bingo-swiateczne.jpg',import.meta.url);

// Rectangles refer to the unmodified 802×803 image; task 6 is left of 5.
export const bingoTaskBounds=Object.freeze({
 1:[14,260,208,393],2:[209,260,400,393],3:[401,260,594,393],4:[596,260,793,393],
 5:[209,395,400,523],6:[14,395,208,523],7:[401,395,594,523],8:[596,395,793,523],
 9:[14,524,208,633],10:[211,524,414,633],11:[416,524,657,633],
 12:[14,636,206,770],13:[209,636,392,770],14:[394,636,582,770],15:[585,636,790,770]
});

let originalPromise;
const originalBoard=()=>originalPromise??=readFile(boardPath).then(bytes=>{
 const image=jpeg.decode(bytes,{useTArray:true,formatAsRGBA:true});
 if(image.width!==802||image.height!==803)throw new Error('Niepoprawne wymiary planszy Bingo.');
 return {bytes,image};
});

function distanceToSegment(x,y,x1,y1,x2,y2){
 const dx=x2-x1,dy=y2-y1;
 const t=Math.max(0,Math.min(1,((x-x1)*dx+(y-y1)*dy)/(dx*dx+dy*dy)));
 return Math.hypot(x-(x1+t*dx),y-(y1+t*dy));
}

function blend(data,offset,color,alpha){
 for(let c=0;c<3;c++)data[offset+c]=Math.round(data[offset+c]*(1-alpha)+color[c]*alpha);
}

function crossOut(data,width,[left,top,right,bottom]){
 const x1=left+22,x2=right-22,y1=top+17,y2=bottom-17;
 for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
  const distance=Math.min(distanceToSegment(x,y,x1,y1,x2,y2),distanceToSegment(x,y,x1,y2,x2,y1));
  const offset=(y*width+x)*4;
  // A soft translucent dark outline keeps the cross visible without hiding the task.
  if(distance<7)blend(data,offset,[35,0,12],0.30);
  if(distance<4.2)blend(data,offset,[255,24,61],0.68);
 }
}

/** Return the original board, or a fresh JPEG with the given task numbers crossed out. */
export async function renderBingoBoard(numbers=[]){
 if(!Array.isArray(numbers))throw new TypeError('Lista zadań Bingo musi być tablicą.');
 const tasks=[...new Set(numbers.map(Number))];
 if(tasks.some(task=>!Number.isInteger(task)||!Object.hasOwn(bingoTaskBounds,task)))throw new RangeError('Numer zadania Bingo musi mieścić się w zakresie 1–15.');
 const {bytes,image}=await originalBoard();
 if(tasks.length===0)return Buffer.from(bytes);
 const data=Uint8Array.from(image.data);
 for(const task of tasks)crossOut(data,image.width,bingoTaskBounds[task]);
 return jpeg.encode({data,width:image.width,height:image.height},82).data;
}

