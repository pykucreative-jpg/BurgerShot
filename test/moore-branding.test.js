import test from 'node:test';
import assert from 'node:assert/strict';
import {commandPreviews,isCourseReminderTitle,currentNotificationTitle,onboardingTemplate,companyPartnershipAnnouncement} from '../src/bot.js';
import {transcriptHtml} from '../src/bingo.js';

test('widoczne podglądy komend i nowe komunikaty mają nazwę Moore Club',()=>{
 const previews=commandPreviews().map(embed=>{const item=embed.toJSON();return [item.author?.name,item.title,item.description,item.footer?.text].join(' ');}).join('\n');
 assert.doesNotMatch(previews,/burger\s*shot/i);
 assert.doesNotMatch(previews,/\/taxi\b/i);
 assert.match(previews,/Moore Club/);
 assert.match(onboardingTemplate,/MOORE CLUB/);
 assert.doesNotMatch(companyPartnershipAnnouncement,/burger\s*shot/i);
});

test('przypomnienia kursów są rozpoznawane pod obiema nazwami bez zmiany historii',()=>{
 assert.equal(isCourseReminderTitle('🍔 EKIPA BURGERSHOT — CZAS NA KURSY!'),true);
 assert.equal(isCourseReminderTitle('💜 EKIPA MOORE CLUB — CZAS NA KURSY!'),true);
 assert.equal(isCourseReminderTitle('Inne przypomnienie'),false);
 assert.equal(currentNotificationTitle('💰 BurgerShot • Nagrody'),'💰 Moore Club • Nagrody');
});

test('nowe archiwum bingo używa marki Moore Club',()=>{
 const html=transcriptHtml({user_name:'Jan',channel_name:'bingo-jan'},[]);
 assert.match(html,/Moore Club — archiwum Bingo/);
 assert.doesNotMatch(html,/BurgerShot/i);
});

