const assert=require('assert'),fs=require('fs');
for(const f of ['account','member','market','manage']){
 const s=fs.readFileSync('public/'+f+'.js','utf8');
 assert(!/marketOTP|otp\/|loginCodeForm/i.test(s));
}
assert(fs.readFileSync('public/member.js','utf8').includes("create?'customer/signup':'login'"));
console.log('PASS password-only customer and staff screens');
