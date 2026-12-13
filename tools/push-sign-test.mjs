// K Desk push-sign-test v1 - FCM(RS256)·APNs(ES256) 서명과 요청 모양을 네트워크 없이 점검 (node tools/push-sign-test.mjs)
import crypto from 'node:crypto';
import * as P from '../src/cs/pushdirect.mjs';
let pass=0, fail=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); c?pass++:fail++;};
const rsa = crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const pem = rsa.privateKey.export({type:'pkcs8',format:'pem'});
const sa = { project_id:'demo-proj', client_email:'kdesk@demo.iam.gserviceaccount.com', private_key: pem, token_uri:'https://oauth2.googleapis.com/token' };
const calls=[];
const fake = async (url, init) => { calls.push({url, init});
  if (url.includes('oauth2')) return new Response(JSON.stringify({access_token:'ya29.test', expires_in:3600}),{status:200});
  if (url.includes('fcm.googleapis.com')) { const b=JSON.parse(init.body); if (b.message.token==='dead') return new Response(JSON.stringify({error:{status:'NOT_FOUND',details:[{errorCode:'UNREGISTERED'}]}}),{status:404}); return new Response('{"name":"x"}',{status:200}); }
  if (url.includes('push.apple.com')) { if (url.endsWith('/gone')) return new Response(JSON.stringify({reason:'Unregistered'}),{status:410}); if (url.endsWith('/bad')) return new Response(JSON.stringify({reason:'BadDeviceToken'}),{status:400}); return new Response(null,{status:200}); }
};
// service account JSON 문자열 (줄바꿈이 \n 로 이스케이프된 실제 형식)
const saParsed = P.parseServiceAccount(JSON.stringify(sa));
const r1 = await P.sendFcm(saParsed, 'tok-1', { title:'고객센터', body:'답변이 도착했어요', data:{kdesk:'reply', ticket_id:42} }, { fetchImpl: fake });
ok(r1.ok, 'FCM 발송 성공 응답');
const tokCall = calls.find(c=>c.url.includes('oauth2'));
const assertion = new URLSearchParams(tokCall.init.body).get('assertion');
const [h,p,s] = assertion.split('.');
const v = crypto.verify('RSA-SHA256', Buffer.from(h+'.'+p), rsa.publicKey, Buffer.from(s,'base64url'));
ok(v, 'FCM 서비스 계정 JWT(RS256) 서명 검증');
const claims = JSON.parse(Buffer.from(p,'base64url'));
ok(claims.scope.includes('firebase.messaging') && claims.iss===sa.client_email, 'JWT 클레임 (scope, iss)');
const send = calls.find(c=>c.url.includes('messages:send'));
const msg = JSON.parse(send.init.body).message;
ok(send.url.includes('/projects/demo-proj/') && send.init.headers.Authorization==='Bearer ya29.test', 'FCM v1 주소 · 액세스 토큰');
ok(msg.data.ticket_id==='42' && msg.data.kdesk==='reply' && msg.notification.title==='고객센터', 'FCM 데이터는 문자열 · 알림 제목');
const before = calls.filter(c=>c.url.includes('oauth2')).length;
await P.sendFcm(saParsed, 'tok-2', { title:'a', body:'b' }, { fetchImpl: fake });
ok(calls.filter(c=>c.url.includes('oauth2')).length===before, '액세스 토큰 재사용 (캐시)');
const r2 = await P.sendFcm(saParsed, 'dead', { title:'a', body:'b' }, { fetchImpl: fake });
ok(!r2.ok && r2.invalid, 'FCM UNREGISTERED → 토큰 삭제 대상');
ok((()=>{try{P.parseServiceAccount('{"x":1}');return false}catch{return true}})(), '잘못된 서비스 계정 거부');

const ec = crypto.generateKeyPairSync('ec',{namedCurve:'P-256'});
const p8 = ec.privateKey.export({type:'pkcs8',format:'pem'});
const p8flat = p8.replace(/\n/g,'');   // 입력칸에 붙여 넣으면 줄바꿈이 사라짐
const cfg = { key:p8flat, keyId:'ABC123DEFG', teamId:'TEAM123456', bundleId:'com.example.game', sandbox:false };
const devTok = 'a'.repeat(64);
const r3 = await P.sendApns(cfg, devTok, { title:'고객센터', body:'답변', data:{kdesk:'reply', ticket_id:42} }, { fetchImpl: fake });
ok(r3.ok, 'APNs 발송 성공 응답 (줄바꿈 없는 .p8 도 읽음)');
const ap = calls.find(c=>c.url.includes('push.apple.com'));
ok(ap.url===`https://api.push.apple.com/3/device/${devTok}` && ap.init.headers['apns-topic']==='com.example.game' && ap.init.headers['apns-push-type']==='alert', 'APNs 주소 · topic · push-type');
const jwt = ap.init.headers.authorization.replace('bearer ','');
const [ah,ac,as] = jwt.split('.');
ok(JSON.parse(Buffer.from(ah,'base64url')).kid==='ABC123DEFG' && JSON.parse(Buffer.from(ac,'base64url')).iss==='TEAM123456', 'APNs JWT kid · iss');
ok(crypto.verify('sha256', Buffer.from(ah+'.'+ac), {key:ec.publicKey, dsaEncoding:'ieee-p1363'}, Buffer.from(as,'base64url')), 'APNs JWT(ES256) 서명 검증');
const body = JSON.parse(ap.init.body);
ok(body.aps.alert.title==='고객센터' && body.kdesk==='reply' && body.ticket_id===42, 'APNs 본문 (aps + 최상위 kdesk 키)');
const r4 = await P.sendApns({...cfg, sandbox:true}, 'gone', {title:'a',body:'b'}, {fetchImpl:fake});
ok(!r4.ok && r4.invalid && calls.at(-1).url.startsWith('https://api.sandbox.push.apple.com'), 'APNs 410 → 삭제 대상 · sandbox 주소');
const r5 = await P.sendApns(cfg, 'bad', {title:'a',body:'b'}, {fetchImpl:fake});
ok(!r5.ok && !r5.invalid && r5.suspect, 'APNs BadDeviceToken → 바로 지우지 않고 실패 횟수만');
console.log(fail? `${fail} FAIL`:`ALL ${pass} PASS`);
