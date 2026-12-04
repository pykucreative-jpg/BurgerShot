import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import {bingoTaskBounds,renderBingoBoard} from '../src/bingo-board.js';

const pixel=(image,x,y)=>image.data.slice((y*image.width+x)*4,(y*image.width+x)*4+3);
const difference=(a,b)=>a.reduce((sum,value,index)=>sum+Math.abs(value-b[index]),0);

test('plansza zachowuje oryginalny rozmiar i układ 5, 6 oraz szerokiego pola 11',async()=>{
 const image=jpeg.decode(await renderBingoBoard([]),{useTArray:true});
 assert.deepEqual([image.width,image.height],[802,803]);
 assert.ok(bingoTaskBounds[6][0]<bingoTaskBounds[5][0]);
 assert.ok(bingoTaskBounds[11][2]-bingoTaskBounds[11][0]>bingoTaskBounds[10][2]-bingoTaskBounds[10][0]);
});

test('skreśla właściwe pole i nie zmienia stanu pomiędzy pracownikami',async()=>{
 const before=jpeg.decode(await renderBingoBoard([]),{useTArray:true});
 const first=jpeg.decode(await renderBingoBoard([5]),{useTArray:true});
 const second=jpeg.decode(await renderBingoBoard([6]),{useTArray:true});
 assert.ok(difference(pixel(before,304,459),pixel(first,304,459))>35);
 assert.ok(difference(pixel(before,110,459),pixel(second,110,459))>35);
 assert.ok(difference(pixel(before,110,459),pixel(first,110,459))<35);
 assert.ok(difference(pixel(before,304,459),pixel(second,304,459))<35);
 assert.deepEqual(await renderBingoBoard([5,5]),await renderBingoBoard([5]));
 await assert.rejects(()=>renderBingoBoard([16]),/1–15/);
});

