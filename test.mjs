import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,examples,cardRow} from './examples/demo-data.mjs';
import {matchCards} from './src/match.mjs';
import {resolvePrintingVariant} from './src/live-match.mjs';
import {applyScanQueue} from './src/model.mjs';
const match=key=>{const [text,badge]=examples[key],hits=matchCards(text,catalog);return resolvePrintingVariant(hits,catalog,{text,badge});};
test('a lost signature marker asks for review',()=>{
 const r=match('ambiguous');
 assert.equal(r.match,null);
 assert.deepEqual(r.choices.map(m=>catalog.cards[m.id][3]),['102','102*']);
});
test('positive signature and promo evidence select the exact variant',()=>{
 assert.equal(catalog.cards[match('signed').match.id][3],'102*');
 assert.equal(catalog.cards[match('promo').match.id][2],'OPP');
 assert.equal(match('plain'),null);
});
test('queueing a demo card does not mutate the prior inventory',()=>{
 const before=[],after=applyScanQueue(before,[{card:cardRow(catalog.cards[0])}],'Demo deck');
 assert.equal(before.length,0);
 assert.equal(after[0].owned,1);
 assert.equal(after[0].folders[0].name,'Demo deck');
});
