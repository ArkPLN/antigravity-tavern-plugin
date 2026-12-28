# Antigravity Tavern Plugin - Windows One-Click Installer
# Pure ASCII + UTF-8 decoded Chinese UI table:
# - Zero BOM: works cleanly with Windows PowerShell 5.1 "irm ... | iex"
# - Pure ASCII file bytes: zero mojibake with PS 5.1 "-File" on any Windows locale
# - Uses npm.cmd everywhere: bypasses default Restricted ExecutionPolicy

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {
  # Newer PowerShell versions enable TLS 1.2+ by default.
}

$script:AgyZhB64 = (
  'eyJ3YXJuX3ByZWZpeCI6Ilvmj5DnpLpdIiwibm9kZV9vayI6IuW3suajgOa1i+WIsCBOb2RlLmpzIHZ7MH3vvIjmu6HotrMg' +
  'Pj0gMjAg6KaB5rGC77yJIiwibm9kZV9pbnN0YWxsaW5nIjoi5pyq5qOA5rWL5YiwIE5vZGUuanMgPj0gMjDvvIzmraPlnKjk' +
  'uIvovb3lronoo4XlrpjmlrnmnIDmlrAgTFRT77yIeDY077yJLi4uIiwibm9kZV9wYXJzZV9lcnIiOiLml6Dms5Xku44gbm9k' +
  'ZWpzLm9yZyDop6PmnpDmnIDmlrAgTFRTIOeJiOacrO+8jOivt+ajgOafpee9kee7nOaIluS7o+eQhuiuvue9ruOAgiIsIm5v' +
  'ZGVfZG93bmxvYWRpbmciOiLmraPlnKjkuIvovb0gTm9kZS5qcyB7MH0gLi4uIiwibm9kZV9tc2lfcnVubmluZyI6Iuato+Wc' +
  'qOmdmem7mOWuieijhSBOb2RlLmpzIHswfSAuLi4iLCJub2RlX21zaV9lcnIiOiJOb2RlLmpzIOWuieijheWksei0pe+8iG1z' +
  'aWV4ZWMgZXhpdD17MH3vvInjgIIiLCJub2RlX2FmdGVyX2VyciI6Ik5vZGUuanMg5a6J6KOF5a6M5oiQ5L2G5b2T5YmN6L+b' +
  '56iL5pyq6K+G5Yir5YiwID49IDIw77yI5a6e5rWLIHZ7MH3vvInvvIzor7fph43lvIAgUG93ZXJTaGVsbCDlkI7ph43or5Xj' +
  'gIIiLCJub2RlX2RvbmUiOiJOb2RlLmpzIHswfSDlronoo4XmiJDlip8iLCJnaXRfb2siOiLlt7Lmo4DmtYvliLAgezB9Iiwi' +
  'Z2l0X2ZldGNoaW5nIjoi5pyq5qOA5rWL5YiwIEdpdO+8jOato+WcqOiOt+WPliBHaXQgZm9yIFdpbmRvd3Mg5pyA5pawIDY0' +
  'IOS9jeWuieijheWMhS4uLiIsImdpdF9wYXJzZV9lcnIiOiLml6Dms5Xop6PmnpAgR2l0IGZvciBXaW5kb3dzIOS4i+i9veWc' +
  'sOWdgO+8jOivt+ajgOafpee9kee7nOaIluaJi+WKqOWuieijhSBHaXTvvJpodHRwczovL2dpdC1zY20uY29tL2Rvd25sb2Fk' +
  'L3dpbiIsImdpdF9kb3dubG9hZGluZyI6Iuato+WcqOS4i+i9vSB7MH0gLi4uIiwiZ2l0X2luc3RhbGxpbmciOiLmraPlnKjp' +
  'nZnpu5jlronoo4UgR2l0IGZvciBXaW5kb3dzIC4uLiIsImdpdF9lcnIiOiJHaXQg5a6J6KOF5aSx6LSl77yIZXhpdD17MH3v' +
  'vInjgIIiLCJnaXRfYWZ0ZXJfZXJyIjoiR2l0IOWuieijheWujOaIkOS9huacquWcqCBQQVRIIOS4reajgOa1i+WIsCBnaXQu' +
  'ZXhl77yM6K+36YeN5byAIFBvd2VyU2hlbGwg5ZCO6YeN6K+V44CCIiwiZ2l0X2RvbmUiOiJHaXQgZm9yIFdpbmRvd3Mg5a6J' +
  '6KOF5oiQ5YqfIiwiYWd5X29rIjoi5bey5qOA5rWL5YiwIEFudGlncmF2aXR5IENMSe+8mnswfSIsImFneV9pbnN0YWxsaW5n' +
  'Ijoi5pyq5qOA5rWL5Yiw54us56uLIEFudGlncmF2aXR5IENMSe+8jOato+WcqOWuieijheWumOaWuSBDTEkuLi4iLCJhZ3lf' +
  'YWZ0ZXJfZXJyIjoiQW50aWdyYXZpdHkgQ0xJIOWuieijheWQjuS7jeacquaJvuWIsCBhZ3kuZXhl77yM6K+36YeN5byAIFBv' +
  'd2VyU2hlbGwg5ZCO6aqM6K+BIGFneSAtLXZlcnNpb27jgIIiLCJhZ3lfZG9uZSI6IkFudGlncmF2aXR5IENMSSDlronoo4Xm' +
  'iJDlip/vvJp7MH0iLCJiYXRfc3RhcnRpbmciOiJbQW50aWdyYXZpdHkgVGF2ZXJuXSDmraPlnKjlkK/liqjml6DlpLQgQUNQ' +
  'IOmFkummhuacjeWKoe+8jOivt+S/neaMgeacrOeql+WPo+W8gOWQry4uLiIsImJhdF9zdGFuZGFsb25lX3N0YXJ0aW5nIjoi' +
  'W1NpbGx5VGF2ZXJuXSDmraPlnKjlkK/liqjnuq/lrpjmlrnphZLppobvvIjkuI3lkKsgQW50aWdyYXZpdHkg5o+S5Lu277yJ' +
  '77yM6K+35L+d5oyB5pys56qX5Y+j5byA5ZCvLi4uIiwiYmF0X2ZhaWxlZCI6IltBbnRpZ3Jhdml0eSBUYXZlcm5dIOacjeWK' +
  'oeW8guW4uOmAgOWHuu+8jOivt+afpeeci+S4iuaWueaKpemUmeS/oeaBr+OAgiIsInBvcnRfZXJyIjoi56uv5Y+j5Y+C5pWw' +
  '6Z2e5rOV77yaezB977yI5pyJ5pWI6IyD5Zu0IDEuLjY1NTM177yJ44CCIiwicG9ydF9wcm9tcHQiOiLor7fovpPlhaXphZLp' +
  'pobnq6/lj6Plj7cgWzEwMjQtNjU1MzXvvIznm7TmjqXlm57ovabpmo/mnLrliIbphY3pq5jkvY3nq6/lj6NdIiwicG9ydF9j' +
  'b25mbGljdCI6Iuerr+WPoyB7MH0g5bey6KKr5Y2g55So77yM6K+35pu05o2i5YW25LuW56uv5Y+j5Y+344CCIiwicHJveHlf' +
  'c2V0Ijoi5bey6YWN572u6L+b56iL5Luj55CG77yaezB9IiwibWVudV90aXRsZSI6Ij09PT09PT09PT09PT09PT0gQW50aWdy' +
  'YXZpdHkgVGF2ZXJuIFBsdWdpbiBXaW5kb3dzIOS4gOmUruWuieijhSA9PT09PT09PT09PT09PT09IiwibWVudV9vcHQxIjoi' +
  'ICAxKSBBbnRpZ3Jhdml0eSBDTEkrU2lsbHlUYXZlcm7ni6znq4vlronoo4XvvIjmjqjojZDvvIkiLCJtZW51X29wdDIiOiIg' +
  'IDIpIOaOpeWFpeeOsOaciemFkummhu+8iFNpbGx5VGF2ZXJuIC8gVGF1cmlUYXZlcm7vvIkiLCJtZW51X29wdDMiOiIgIDMp' +
  'IOazqOWGjOS4uiBBbnRpZ3Jhdml0eSDlhoXnva7mj5Lku7bvvIjlhoXltYzlnKjmoYzpnaLnq6/lhoXkvb/nlKjvvIkiLCJt' +
  'ZW51X29wdDQiOiIgIDQpIOmDqOe9suS4uui/nOerr+i/kOihjOiKgueCue+8iOS4jeijhemFkummhu+8iSIsIm1lbnVfcHJv' +
  'bXB0Ijoi6K+36YCJ5oup5pON5L2cIFsxLzIvMy80LzUvNu+8jOm7mOiupCAxXSIsIm1lbnVfaW52YWxpZCI6IuaXoOaViOmA' +
  'ieaLqe+8mnswfe+8iOivt+i+k+WFpSAx44CBMuOAgTPjgIE044CBNSDmiJYgNu+8ieOAgiIsIm1vZGVfZXJyIjoi5LiN5pSv' +
  '5oyB55qE5qih5byP77yaezB977yI5LuF5pSv5oyBIGRlc2t0b3AgLyBjbGkgLyBleHRlcm5hbCAvIHRhdXJpdGF2ZXJuIC8g' +
  'dXBkYXRlIC8gdW5pbnN0YWxsIC8gbm9kZe+8iSIsIm1vZGVfc3VtbWFyeSI6IuaJp+ihjOaooeW8j++8mnswfSB8IOaPkuS7' +
  'tuebruW9le+8mnsxfSIsImRlc2t0b3BfbWlzc2luZ18xIjoi5pyq5qOA5rWL5Yiw5pys5Zyw5bey5a6J6KOFIEFudGlncmF2' +
  'aXR5IOahjOmdouerr++8iGh0dHBzOi8vYW50aWdyYXZpdHkuZ29vZ2xlL2Rvd25sb2Fk77yJ44CCIiwiZGVza3RvcF9taXNz' +
  'aW5nXzIiOiLohJrmnKzlsIbnu6fnu63lrozmiJDmj5Lku7bpg6jnvbLvvIzlkI7nu63lronoo4XlubbmiZPlvIAgQW50aWdy' +
  'YXZpdHkg5qGM6Z2i56uv5Y2z5Y+v55u05o6l5L2/55So44CCIiwicmVwb191cGRhdGluZyI6IuajgOa1i+WIsOW3suacieS7' +
  'k+W6k+ebruW9le+8jOato+WcqOWwneivleabtOaWsO+8mnswfSIsInJlcG9fcHVsbF93YXJuIjoiZ2l0IHB1bGwg5pyq6IO9' +
  '5b+r6L+b5pu05paw77yM5bCG5Z+65LqO5b2T5YmN5pys5Zyw5Luj56CB57un57ut5p6E5bu66YOo572y44CCIiwicmVwb19j' +
  'bG9uaW5nIjoi5q2j5Zyo5YWL6ZqG5LuT5bqT77yaezB9IiwicmVwb19jbG9uZV9lcnIiOiJnaXQgY2xvbmUg5aSx6LSl77yI' +
  'ZXhpdD17MH3vvInjgIIiLCJucG1faW5zdGFsbGluZyI6Iuato+WcqOWuieijheS+nei1li4uLiIsIm5wbV9pbnN0YWxsX2Vy' +
  'ciI6Im5wbS5jbWQgaW5zdGFsbCDlpLHotKXvvIhleGl0PXswfe+8ieOAgiIsImRlcGxveV9ydW5uaW5nIjoi5q2j5Zyo5omn' +
  '6KGM5qGM6Z2i56uv5LiA6ZSu5p6E5bu644CB6YOo572y5o+S5Lu25LiO6aKE6KOF54us56uLIFNpbGx5VGF2ZXJuLi4uIiwi' +
  'ZGVwbG95X2VyciI6Im5wbS5jbWQgcnVuIGRlcGxveSDlpLHotKXvvIhleGl0PXswfe+8ieOAgiIsImJ1aWxkX3J1bm5pbmci' +
  'OiLmraPlnKjnvJbor5Hmj5Lku7blubbpooToo4Xni6znq4sgU2lsbHlUYXZlcm4uLi4iLCJidWlsZF9vbmx5X3J1bm5pbmci' +
  'OiLmraPlnKjnvJbor5Hmj5Lku7bkuqfniakuLi4iLCJidWlsZF9lcnIiOiJucG0uY21kIHJ1biBidWlsZCDlpLHotKXvvIhl' +
  'eGl0PXswfe+8ieOAgiIsInN0X2luc3RhbGxfZXJyIjoi6aKE6KOFIFNpbGx5VGF2ZXJuIOWksei0pe+8iGV4aXQ9ezB977yJ' +
  '44CCIiwiYmF0X25hbWVfZGVza3RvcCI6IuWQr+WKqOmFkummhi3mtY/op4jlmajmqKHlvI8uYmF0IiwiYmF0X25hbWVfY2xp' +
  'Ijoi5ZCv5Yqo6YWS6aaGLmJhdCIsImJhdF9yZXBvX29rIjoi5bey55Sf5oiQ5b+r5o235ZCv5Yqo6ISa5pys77yaezB9Iiwi' +
  'YmF0X2Rlc2t0b3Bfb2siOiLlt7LlnKjmoYzpnaLnlJ/miJDlv6vmjbfmlrnlvI/vvJp7MH0iLCJleHRfc2Nhbm5pbmciOiLm' +
  'raPlnKjmiavmj4/mnKzmnLrlt7LmnInnmoQgU2lsbHlUYXZlcm4g55uu5b2VLi4uIiwiZXh0X2ZvdW5kX3RpdGxlIjoi5qOA' +
  '5rWL5Yiw5Lul5LiL5bey5pyJIFNpbGx5VGF2ZXJuIOebruW9le+8miIsImV4dF9mb3VuZF9tYW51YWwiOiIgIDApIOaJi+WK' +
  'qOi+k+WFpeWFtuS7lumFkummhuagueebruW9lSIsImV4dF9jaG9vc2VfcHJvbXB0Ijoi6K+36YCJ5oup6KaB5o6l5YWl55qE' +
  '6YWS6aaG57yW5Y+3IFvpu5jorqQgMV0iLCJleHRfY2hvb3NlX2ludmFsaWQiOiLpnZ7ms5XnvJblj7fvvJp7MH3jgIIiLCJl' +
  'eHRfaW5wdXRfcHJvbXB0Ijoi6K+36L6T5YWl77yI5oiW55u05o6l5ouW5YWl77yJ546w5pyJIFNpbGx5VGF2ZXJuIOagueeb' +
  'ruW9lei3r+W+hCIsImV4dF9ub3RfZm91bmRfYXV0byI6IuacquiHquWKqOaOoua1i+WIsOeOsOaciSBTaWxseVRhdmVybiDn' +
  'm67lvZXjgIIiLCJleHRfbm9uX2ludGVyYWN0aXZlX25lZWQiOiLpnZ7kuqTkupIgZXh0ZXJuYWwg5qih5byP6ZyA5oyH5a6a' +
  'IC1TdFJvb3QgPOeOsOaciemFkummhuagueebruW9lT7vvIjmnKroh6rliqjlrprkvY3liLDllK/kuIDphZLppobvvInjgIIi' +
  'LCJleHRfYXV0b19waWNrZWQiOiLlt7Loh6rliqjlrprkvY3liLDllK/kuIDnjrDmnInphZLppobvvJp7MH0iLCJleHRfZGly' +
  'X21pc3NpbmciOiLmjIflrprnmoTphZLppobnm67lvZXkuI3lrZjlnKjvvJp7MH0iLCJleHRfZGlyX3dhcm4iOiLor6Xnm67l' +
  'vZXmnKrmo4DmtYvliLDlhbjlnosgU2lsbHlUYXZlcm4g5qCH6K+G77yIcGFja2FnZS5qc29uIC8gc2VydmVyLmpz77yJ77yM' +
  '5bCG57un57ut5bCd6K+V5oyJ5qCH5YeG55uu5b2V57uT5p6E5rOo5YWl5o+S5Lu277yaezB9IiwiZXh0X2V4cG9ydGluZyI6' +
  'Iuato+WcqOWQkeeOsOaciemFkummhuazqOWFpeaPkuS7tu+8mnswfSIsImV4dF9leHBvcnRfZXJyIjoi5a+85Ye65o+S5Lu2' +
  '5Yiw546w5pyJ6YWS6aaG5aSx6LSl77yIZXhpdD17MH3vvInjgIIiLCJleHRfY2ZnX29rIjoi5bey5qOA5rWL5Yiw546w5pyJ' +
  '6YWS6aaGIGNvbmZpZy55YW1sIOW3suW8gOWQryBlbmFibGVTZXJ2ZXJQbHVnaW5zOiB0cnVl44CCIiwiZXh0X2NmZ19taXNz' +
  'aW5nIjoi5pyq5Zyo546w5pyJ6YWS6aaG55uu5b2V5om+5YiwIGNvbmZpZy55YW1s77yM6K+35byA5ZCvIGVuYWJsZVNlcnZl' +
  'clBsdWdpbnM6IHRydWUg5ZCO6YeN5ZCv6YWS6aaG44CCIiwiZXh0X2NmZ19uZWVkX3Byb21wdCI6IuajgOa1i+WIsOeOsOac' +
  'iemFkummhiBjb25maWcueWFtbCDmnKrlvIDlkK8gZW5hYmxlU2VydmVyUGx1Z2luczogdHJ1Ze+8jOaYr+WQpuiHquWKqOWk' +
  'h+S7veS4uiBjb25maWcueWFtbC5hZ3ktYmFrIOW5tuW8gOWQr++8n1tZL25dIiwiZXh0X2NmZ191cGRhdGVkIjoi5bey5aSH' +
  '5Lu95Y6f6YWN572u6IezIHswfe+8jOW5tuW8gOWQryBlbmFibGVTZXJ2ZXJQbHVnaW5zOiB0cnVl44CCIiwiZXh0X2NmZ19z' +
  'a2lwcGVkIjoi5bey5L+d5oyBIGNvbmZpZy55YW1sIOWOn+agt+S4jeWPmO+8jOivt+aJi+WKqOW8gOWQryBlbmFibGVTZXJ2' +
  'ZXJQbHVnaW5zOiB0cnVlIOWQjumHjeWQr+mFkummhuOAgiIsImV4dF9jZmdfbm9uaW50ZXJhY3RpdmUiOiLmo4DmtYvliLAg' +
  'Y29uZmlnLnlhbWwg5pyq5byA5ZCvIGVuYWJsZVNlcnZlclBsdWdpbnM6IHRydWXvvIzor7fmiYvliqjmlLnkuLogdHJ1ZSDl' +
  'kI7ph43lkK/phZLppobjgIIiLCJwYXRoc190aXRsZSI6IuWuieijheS9jee9ruaxh+aAu++8miIsInBhdGhfcmVwbyI6IiAg' +
  '5o+S5Lu255uu5b2V77yaICAgICAgezB9IiwicGF0aF9zdF9hcHAiOiIgIOeLrOeri+mFkummhueoi+W6j++8miAgezB9Iiwi' +
  'cGF0aF9zdF9kYXRhIjoiICDni6znq4vphZLppobmlbDmja7vvJogIHswfSIsImRvbmVfYmFubmVyIjoiPT09PT09PT09PT09' +
  'PT09PSDlronoo4XkuI7pg6jnvbLlrozmiJAgPT09PT09PT09PT09PT09PSIsImRvbmVfdXJsIjoi6YWS6aaG6K6/6Zeu5Zyw' +
  '5Z2A77yaaHR0cDovLzEyNy4wLjAuMTp7MH0vIiwiZG9uZV9leHRfdXJsIjoi6YWS6aaG6K6/6Zeu5Zyw5Z2A77yaaHR0cDov' +
  'LzEyNy4wLjAuMTp7MH0v77yI6YeN5ZCv546w5pyJIFNpbGx5VGF2ZXJuIOWQjuaJk+W8gO+8iSIsImRvbmVfZGVza3RvcF8x' +
  'IjoiMS4g5omT5byAIEFudGlncmF2aXR5IOahjOmdouerr+W5tuWQr+eUqOaPkuS7tu+8jOWcqOS+p+i+uSBBdXggUGFuZSDm' +
  'iZPlvIAgU2lsbHlUYXZlcm7vvJsiLCJkb25lX2Rlc2t0b3BfMiI6IiAgIOaIluiAheebtOaOpeWPjOWHu+mFkummhuebruW9' +
  'lS/mj5Lku7bnm67lvZXkuK3nmoTjgIzlkK/liqjphZLppoYt5rWP6KeI5Zmo5qih5byPLmJhdOOAjeWcqOa1j+iniOWZqOS4' +
  'reS9v+eUqO+8iOWmgumcgOaUvuWIsOahjOmdouWPr+iHquihjOaLluWHuuW/q+aNt+aWueW8j++8ieOAgiIsImRvbmVfY2xp' +
  'XzEiOiIxLiDnm7TmjqXlj4zlh7vphZLppobnm67lvZUv5o+S5Lu255uu5b2V5Lit55qE44CM5ZCv5Yqo6YWS6aaGLmJhdOOA' +
  'je+8jOeUqOa1j+iniOWZqOaJk+W8gOS4iuaWuemFkummhuWcsOWdgO+8iOWmgumcgOaUvuWIsOahjOmdouWPr+iHquihjOaL' +
  'luWHuuW/q+aNt+aWueW8j++8ieOAgiIsImRvbmVfZXh0XzEiOiIxLiDlt7LlsIbmj5Lku7bms6jlhaXliLDkvaDnmoTnjrDm' +
  'nInphZLppobvvJp7MH0iLCJkb25lX2V4dF8yIjoiICAgLSDmnI3liqHnq6/mj5Lku7bvvJp7MH0iLCJkb25lX2V4dF8zIjoi' +
  'ICAgLSDliY3nq6/mianlsZXvvJogIHswfSIsImRvbmVfZXh0XzQiOiIyLiDor7fph43lkK/kvaDnmoTnjrDmnIkgU2lsbHlU' +
  'YXZlcm7vvIzmiZPlvIDpobXpnaLlkI7ov5vlhaXmj5Lku7bmjqfliLbkuK3lv4Pngrnlh7vjgIznvZHpobXnmbvlvZXjgI3l' +
  'rozmiJDkuKrkurogR29vZ2xlIOi0puWPt+aOiOadg+WNs+WPr+W8gOiBiu+8gSIsImRvbmVfY29tbW9uXzIiOiIyLiDmj5Lk' +
  'u7blt7Loh6rliqjlvIDlkK/pu5jorqQgQUNQIOaooeW8j+W5tuiHquWKqOi/nuaOpSBBUEkg56uv54K544CCIiwiZG9uZV9j' +
  'b21tb25fMyI6IjMuIOmmluasoeS9v+eUqOWPqumcgOWcqOmFkummhuaPkuS7tuaOp+WItuS4reW/g+eCueWHu+OAjOe9kemh' +
  'teeZu+W9leOAje+8jOWujOaIkOS4quS6uiBHb29nbGUg6LSm5Y+35o6I5p2D5Y2z5Y+v5byA6IGK77yBIiwidW5pbnN0X3N0' +
  'YXJ0IjoiPT09PT09PT09PT09PT09PSDljbjovb0gQW50aWdyYXZpdHkgVGF2ZXJuIFBsdWdpbiA9PT09PT09PT09PT09PT09' +
  'IiwidW5pbnN0X3JlbW92ZWQiOiLlt7Lnp7vpmaTvvJp7MH0iLCJ1bmluc3Rfc2tpcF9yZXBvIjoi6Lez6L+H5Yig6Zmk55uu' +
  '5b2V77yI5pyq6K+G5Yir5Li65pys5o+S5Lu25LuT5bqT55uu5b2V77yJ77yaezB9IiwidW5pbnN0X3JlcG9fbG9ja2VkIjoi' +
  '55uu5b2V6KKr5b2T5YmN57uI56uv5oiW5YW25LuW6L+b56iL5Y2g55So77yM5pyq6IO95a6M5YWo5Yig6Zmk77yM6K+35YWz' +
  '6Zet5Y2g55So5ZCO5omL5Yqo5Yig6Zmk77yaezB9IiwidW5pbnN0X25vdGhpbmciOiLmnKrmo4DmtYvliLDlj6/np7vpmaTn' +
  'moTmj5Lku7bmrovnlZnmlofku7bjgIIiLCJ1bmluc3RfZG9uZSI6IuWNuOi9veWujOaIkO+8gSIsInVuaW5zdF9kb25lX3dp' +
  'dGhfc3QiOiLljbjovb3lrozmiJDvvIHlt7Lov57lkIzni6znq4vlronoo4XnmoQgU2lsbHlUYXZlcm4g5LiA5bm256e76Zmk' +
  '44CCIiwidW5pbnN0X21hbmFnZWRfZm91bmQiOiLmo4DmtYvliLDpgJrov4fmlrnlvI8gMSDni6znq4vlronoo4XnmoQgU2ls' +
  'bHlUYXZlcm7vvIjlkKvop5LoibLljaHkuI7ogYrlpKnorrDlvZXvvInvvJp7MH0iLCJ1bmluc3Rfa2VlcF9wcm9tcHQiOiLm' +
  'mK/lkKbkv53nlZnor6Xni6znq4vphZLppobvvJ9bWS9u77yM6buY6K6k5L+d55WZXSIsInVuaW5zdF9rZXB0X2JhdCI6IuW3' +
  'suS/neeVmee6r+WumOaWuemFkummhuW5tuabtOaWsOWQr+WKqOW/q+aNt+aWueW8j++8iOS4jeWQq+acrOaPkuS7tu+8jOWc' +
  'sOWdgCBodHRwOi8vMTI3LjAuMC4xOjE4NzY1L++8ie+8mnswfSIsInVuaW5zdF9kYXRhX25vdGUiOiLmj5DnpLrvvJrni6zn' +
  'q4vphZLppobmlbDmja7nm67lvZXlt7Lljp/moLfkv53nlZnvvJp7MH0iLCJoZWxwX3RleHQiOiLnlKjms5XvvJpwb3dlcnNo' +
  'ZWxsIC1FeGVjdXRpb25Qb2xpY3kgQnlwYXNzIC1GaWxlIHNjcmlwdHNcXHNldHVwLXdpbmRvd3MucHMxIFstTW9kZSBkZXNr' +
  'dG9wfGNsaXxleHRlcm5hbHx0YXVyaXRhdmVybnx1cGRhdGV8dW5pbnN0YWxsfG5vZGVdIFstTm9kZU1vZGVdIFstUGFpcl0g' +
  'Wy1Ob2RlVXBkYXRlXSBbLU5vZGVVbmluc3RhbGxdIFstTm9kZVBvcnQgMTg3NjddIFstTm9kZU5ldE1vZGUgYXV0b3x2cG58' +
  'bGFufHB1YmxpY3xwcm94eV0gWy1Ob2RlUHVibGljSXAgPGlwPl0gWy1Ob2RlTmFtZSA8bmFtZT5dIFstUHVibGljRW5kcG9p' +
  'bnQgPHVybD5dIFstVHRFeGUgPHRhdXJpdGF2ZXJuLmV4ZT5dIFstVHREYXRhRGlyIDxkaXI+XSBbLVN0Um9vdCA855uu5b2V' +
  'Pl0gWy1Qb3J0IDE4NzY1XSBbLVByb3h5IGh0dHA6Ly8uLi5dIFstSW5zdGFsbERpciA855uu5b2VPl0gWy1SZXBvVXJsIDzl' +
  'nLDlnYA+XSBbLVVwZGF0ZV0gWy1Vbmluc3RhbGxdIFstTm9uSW50ZXJhY3RpdmVdIiwibWVudV9vcHQ1IjoiICA1KSDmm7Tm' +
  'lrDmnKzmj5Lku7YiLCJ2ZXJfdW5rbm93biI6IuacquefpSIsInByZXNzX2VudGVyX2V4aXQiOiLmjInlm57ovabplK7lhbPp' +
  'l63nqpflj6MuLi4iLCJ1cGRhdGVfc3RhcnQiOiI9PT09PT09PT09PT09PT09IOabtOaWsCBBbnRpZ3Jhdml0eSBUYXZlcm4g' +
  'UGx1Z2luID09PT09PT09PT09PT09PT0iLCJ1cGRhdGVfY2hlY2tpbmciOiLmraPlnKjmo4Dmn6XmnKzlnLDniYjmnKzkuI7o' +
  'v5znqIvku5PlupPmnIDmlrDniYjmnKwuLi4iLCJ1cGRhdGVfdmVyX2xvY2FsIjoi5pys5Zyw5LuT5bqT54mI5pys77yaezB9' +
  'IiwidXBkYXRlX3Zlcl9kZXBsb3llZCI6IuW9k+WJjeW3sumDqOe9sueJiOacrO+8iFNUIC8g5qGM6Z2i5YaF572u77yJ77ya' +
  'dnswfSIsInVwZGF0ZV92ZXJfcmVtb3RlIjoi5LuT5bqT5pyA5paw54mI5pys77yaezB9IiwidXBkYXRlX3Zlcl9yZW1vdGVf' +
  'YmVoaW5kIjoi5LuT5bqT5pyA5paw54mI5pys77yaezB977yI6JC95ZCOIHsxfSDkuKrmj5DkuqTvvIkiLCJ1cGRhdGVfcmVt' +
  'b3RlX3Vua25vd24iOiLmnKrog73ojrflj5bov5znqIvku5PlupPmnIDmlrDmj5DkuqTkv6Hmga/vvIjnvZHnu5zlj5fpmZDm' +
  'iJbmnKrphY3nva7ov5znq6/liIbmlK/vvInvvIzlj6/pgInmi6nln7rkuo7mnKzlnLDku6PnoIHnu6fnu63lkIzmraXjgIIi' +
  'LCJ1cGRhdGVfYWxyZWFkeV9sYXRlc3QiOiLlvZPliY3lt7LmmK/mnIDmlrDniYjmnKzvvJp7MH0iLCJ1cGRhdGVfY29uZmly' +
  'bV9uZXciOiLmo4DmtYvliLDmlrDniYjmnKzmiJblvoXlkIzmraXlj5jmm7TvvIzmmK/lkKbnq4vljbPmm7TmlrDvvJ9bWS9u' +
  'XSIsInVwZGF0ZV9jb25maXJtX2ZvcmNlIjoi5b2T5YmN5bey5piv5pyA5paw54mI5pys77yM5piv5ZCm5LuN6KaB5by65Yi2' +
  '6YeN5paw5p6E5bu65bm25ZCM5q2l77yfW3kvTl0iLCJ1cGRhdGVfY29uZmlybV9vZmZsaW5lIjoi5pyq6IO96L+e5o6l6L+c' +
  '56iL5LuT5bqT5qOA5p+l5pu05paw77yM5piv5ZCm5Z+65LqO5b2T5YmN5pys5Zyw5Luj56CB6YeN5paw5p6E5bu65bm25ZCM' +
  '5q2l77yfW1kvbl0iLCJ1cGRhdGVfY2FuY2VsbGVkIjoi5bey5Y+W5raI5pu05paw77yM5pyq5YGa5Lu75L2V5pS55Yqo44CC' +
  'IiwidXBkYXRlX3JlcG9fbWlzc2luZyI6IuacquajgOa1i+WIsOW3suWuieijheeahOaPkuS7tuS7k+W6k+ebruW9le+8mnsw' +
  'feOAguivt+WFiOmAieaLqSAxLzIvMyDlrozmiJDlronoo4XvvIzmiJbpgJrov4cgLUluc3RhbGxEaXIg5oyH5a6a5bey5pyJ' +
  '5LuT5bqT6Lev5b6E44CCIiwidXBkYXRlX2Rlc2t0b3Bfc3luYyI6IuajgOa1i+WIsCBBbnRpZ3Jhdml0eSDmoYzpnaLnq6/p' +
  'g6jnvbLvvIzmraPlnKjlkIzmraXmj5Lku7bkuqfnianvvIjkv53nlZnml6LmnInphY3nva7kuI7kvJror53nu5HlrprvvIku' +
  'Li4iLCJ1cGRhdGVfZGVza3RvcF9vayI6IuW3suWujOaIkOahjOmdouerr+aPkuS7tuS4juaJmOeuoemFkummhuS6p+eJqeab' +
  'tOaWsOOAguWmguahjOmdouerr+ato+WcqOi/kOihjO+8jOivt+WcqOaPkuS7tumhteWFs+mXreWGjeW8gOWQr+S4gOasoeaP' +
  'kuS7tuS7peWKoOi9veaWsOeJiCBMYXVuY2hlcuOAgiIsInVwZGF0ZV9tYW5hZ2VkX3N5bmMiOiLmo4DmtYvliLDni6znq4vm' +
  'iZjnrqEgU2lsbHlUYXZlcm7vvIzmraPlnKjlkIzmraXmnIDmlrDmj5Lku7bkuqfnianvvIjkuI3mlLnliqjnq6/lj6PkuI7l' +
  'rZjmoaPvvIkuLi4iLCJ1cGRhdGVfbWFuYWdlZF9vayI6IuW3suWujOaIkOeLrOeri+aJmOeuoSBTaWxseVRhdmVybiDmj5Lk' +
  'u7bmm7TmlrDjgILlpoLphZLppobmraPlnKjov5DooYzvvIzor7flhbPpl63ml6fnqpflj6PlkI7ph43mlrDlj4zlh7vjgIzl' +
  'kK/liqjphZLppoYuYmF044CN44CCIiwidXBkYXRlX2V4dF9zeW5jIjoi5qOA5rWL5Yiw5bey5o6l5YWl55qE546w5pyJIFNp' +
  'bGx5VGF2ZXJu77yM5q2j5Zyo5ZCM5q2l5pyA5paw5o+S5Lu25Lqn54mp77yaezB9IiwidXBkYXRlX2V4dF9vayI6IuW3suWu' +
  'jOaIkOeOsOaciSBTaWxseVRhdmVybiDmj5Lku7bmm7TmlrDvvJp7MH3vvIjor7fph43lkK/or6XphZLppobkvb/lhbbnlJ/m' +
  'lYjvvInjgIIiLCJ1cGRhdGVfZXh0X21pc3NpbmciOiLot7Pov4flt7LkuI3lrZjlnKjnmoTlpJbpg6jphZLppobot6/lvoTv' +
  'vJp7MH0iLCJ1cGRhdGVfbm9fdGFyZ2V0Ijoi5o+S5Lu25LuT5bqT5Luj56CB5bey5a6M5oiQ5ouJ5Y+W5LiO57yW6K+R77yM' +
  '5L2G5pyq5qOA5rWL5Yiw5bey6YOo572y55uu5qCH77yb5aaC6ZyA6YOo572y6K+36YeN5paw6L+Q6KGM6ISa5pys6YCJ5oup' +
  'IDEvMi8z44CCIiwidXBkYXRlX2RvbmUiOiI9PT09PT09PT09PT09PT09IOaPkuS7tuabtOaWsOaIkOWKnyA9PT09PT09PT09' +
  'PT09PT09IiwidXBkYXRlX3Zlcl9yZXN1bHQiOiLmm7TmlrDmiJDlip/vvIHniYjmnKzvvJp7MH0gLT4gezF977yI5b2T5YmN' +
  '6L+Q6KGM54mI5pys77yaezF977yJIiwidXBkYXRlX3Zlcl9yZXN1bHRfc2FtZSI6IuWQjOatpeWujOaIkO+8geW9k+WJjeeJ' +
  'iOacrO+8mnswfSIsIm1lbnVfb3B0NiI6IiAgNikg5Y246L295pys5o+S5Lu2IiwiYmF0X25hbWVfbm9kZSI6IuWQr+WKqOi/' +
  'nOerr+iKgueCuS5iYXQiLCJiYXRfbm9kZV9zdGFydGluZyI6IltBbnRpZ3Jhdml0eSBUYXZlcm5dIOato+WcqOWQr+WKqCBS' +
  'ZW1vdGUgQUNQIE5vZGXvvIzor7fkv53mjIHmnKznqpflj6PlvIDlkK8uLi4iLCJub2RlX3RpdGxlIjoiPT0gQW50aWdyYXZp' +
  'dHkgVGF2ZXJuIFJlbW90ZSBBQ1AgTm9kZSAoV2luZG93cyDkuIDplK7pg6jnvbIpID09Iiwibm9kZV9uZXRfdGl0bGUiOiI9' +
  'PSDmmbrog73nvZHnu5zmo4DmtYvvvIhSZW1vdGUgQUNQIE5vZGUg57uE572R5pa55byP77yJID09Iiwibm9kZV9uZXRfdnBu' +
  'X2RldGVjdGVkIjoi5qOA5rWL5YiwIE1lc2ggVlBOIC8gVGFpbHNjYWxlIElQ77yaezB9Iiwibm9kZV9uZXRfbGFuX2RldGVj' +
  'dGVkIjoi5qOA5rWL5Yiw5bGA5Z+f572RIElQ77yaezB9Iiwibm9kZV9uZXRfb3B0MV9yZWMiOiIgIDEpIE1lc2ggVlBOIC8g' +
  'VGFpbHNjYWxlIOengee9keebtOi/nu+8iOaOqOiNkO+8jOmbtuWFrOe9keaatOmcsu+8iSIsIm5vZGVfbmV0X29wdDEiOiIg' +
  'IDEpIE1lc2ggVlBOIC8gVGFpbHNjYWxlIOengee9keebtOi/niIsIm5vZGVfbmV0X29wdDJfcmVjIjoiICAyKSDlsYDln5/n' +
  'vZHnm7Tov57vvIhMQU4gMC4wLjAuMO+8jOaOqOiNkO+8iSIsIm5vZGVfbmV0X29wdDIiOiIgIDIpIOWxgOWfn+e9keebtOi/' +
  'nu+8iExBTiAwLjAuMC4w77yJIiwibm9kZV9uZXRfb3B0MyI6IiAgMykg5YWs572R6Ieq562+IEhUVFBTIOebtOi/nu+8iOmb' +
  'tuWfn+WQjS/pm7blj43ku6PvvIzoh6rliqjnlJ/miJAgRUNEU0EgUC0yNTYg6K+B5Lmm77yJIiwibm9kZV9uZXRfb3B0NCI6' +
  'IiAgNCkg5bey5pyJ5Y+N5ZCR5Luj55CGIC8gU1NIIOmap+mBk++8iOS7heebkeWQrCAxMjcuMC4wLjHvvIkiLCJub2RlX25l' +
  'dF9wcm9tcHQiOiLor7fpgInmi6nnu4TnvZHmlrnlvI8gWzEvMi8zLzTvvIzpu5jorqQgezB9XSIsIm5vZGVfbmV0X2ludmFs' +
  'aWQiOiLpnZ7ms5Xnu4TnvZHpgInmi6nvvJp7MH0iLCJub2RlX3Zwbl9taXNzaW5nIjoi5pyq5qOA5rWL5YiwIFRhaWxzY2Fs' +
  'ZSAvIFdpcmVHdWFyZCAvIFplcm9UaWVyIC8gRWFzeVRpZXIgLyBOZWJ1bGEg6Jma5ouf572R5Y2hIElQ77yM6K+35pS555So' +
  'IGxhbi9wdWJsaWMvcHJveHnjgIIiLCJub2RlX3B1Yl9pcF9wcm9tcHQiOiLor7fovpPlhaXlhaznvZEgSVDvvIjnlKjkuo7l' +
  'hpnlhaXoh6rnrb4gSFRUUFMg6K+B5LmmIFNBTu+8iSIsIm5vZGVfY2VydF9vayI6IuW3sueUn+aIkOWGhee9riBFQ0RTQSBQ' +
  'LTI1NiBIVFRQUyDor4HkuabvvJp7MH0iLCJub2RlX2NlcnRfZXJyIjoi55Sf5oiQ6Ieq562+IEhUVFBTIOivgeS5puWksei0' +
  'pe+8jOivt+WuieijhSBPcGVuU1NMIOaIluajgOafpSBQb3dlclNoZWxsIOeOr+Wig+OAgiIsIm5vZGVfbG9naW5fcHJvbXB0' +
  'Ijoi5piv5ZCm546w5Zyo5Zyo5pys5py657uI56uv5omn6KGMIGFneSBhY3AgLS1sb2dpbiDnmbvlvZUgR29vZ2xlIOi0puWP' +
  't++8n++8iOWbnui9pum7mOiupO+8muWQpu+8jOmFjeWvueWQjuWcqOmFkummhuaOp+WItuWPsOeCueOAjOe9kemhteeZu+W9' +
  'leOAjeabtOaWueS+v++8m+WmguacieWuieWFqOmhvuiZkeaDs+WcqOe7iOerr+eZu+W9leivt+i+k+WFpSB577yJIiwibm9k' +
  'ZV9md19wcm9tcHQiOiLmmK/lkKbkuLrnq6/lj6MgezB9IOa3u+WKoCBXaW5kb3dzIOmYsueBq+WimeaUvuihjOinhOWIme+8' +
  'iOmcgOeuoeeQhuWRmOadg+mZkO+8ie+8n++8iOWbnui9pum7mOiupO+8muaYr++8jOi+k+WFpSBuIOi3s+i/h++8iSIsIm5v' +
  'ZGVfZndfb2siOiLlt7Lmt7vliqDpmLLngavlopnlhaXnq5nop4TliJnvvIjnq6/lj6MgezB977yJ44CCIiwibm9kZV9md19z' +
  'a2lwIjoi5pyq6IO96Ieq5Yqo5re75Yqg6Ziy54Gr5aKZ6KeE5YiZ77yM5aaC5bGA5Z+f572R5peg5rOV6L+e6YCa6K+35omL' +
  '5Yqo5pS+6KGM56uv5Y+jIHswfeOAgiIsIm5vZGVfcGFpcl9vayI6IuS4gOmUrumFjeWvueS4su+8iOS7heWcqOW9k+WJjeaO' +
  'p+WItuWPsOaYvuekuu+8jOS4jeS8muWGmeWFpeaXpeW/l+aWh+S7tu+8ie+8miIsIm5vZGVfcGFpcl9oaW50Ijoi6K+35aSN' +
  '5Yi25pW06KGMIGFneS1ub2RlOi8vdjEvLi4u77yM57KY6LS05YiwIFNpbGx5VGF2ZXJu44CM6auY57qn6K6+572uIC0+IOa3' +
  'u+WKoOiKgueCuSAtPiDnspjotLTkuIDplK7phY3lr7nkuLLjgI3jgIIiLCJub2RlX3BhaXJfcHJveHlfaGludCI6IuWPjeS7' +
  'oyAvIFNTSCDpmqfpgZPmj5DnpLrvvJrlnKggU2lsbHlUYXZlcm4g57KY6LS05q2k6YWN5a+55Liy5ZCO77yM5bCG6K6/6Zeu' +
  '5Zyw5Z2A5pS55Li65oKo55qEIGh0dHBzOi8vPOWfn+WQjT4g5oiW6L2s5Y+R56uv5Y+j44CCIiwibm9kZV91cGRhdGVfb2si' +
  'OiJSZW1vdGUgQUNQIE5vZGUg5pu05paw5a6M5oiQ77yI5bey5L+d55WZ6IqC54K55a+G6ZKl44CB6K+B5Lmm5LiO6YWN572u' +
  '77yJ44CCIiwibm9kZV91bmluc3Rfb2siOiJSZW1vdGUgQUNQIE5vZGUg5Y246L295a6M5oiQ77yI5bey5L+d55WZIE5vZGUu' +
  'anPjgIFHaXTjgIFhZ3kg5Yet5o2u5LiO6IqC54K55pWw5o2u77yJ44CCIiwibm9kZV9zdGFydF9iYXRfaGludCI6IuWBnOat' +
  'ouWQjuWPsOiKgueCue+8muWPjOWHu+aPkuS7tuebruW9leS4reeahOOAjOWBnOatoui/nOerr+iKgueCuS5iYXTjgI3jgILp' +
  'h43mlrDlkK/liqjvvJrlgZzmraLlkI7lj4zlh7vjgIzlkK/liqjov5znq6/oioLngrkuYmF044CN44CCIiwibm9kZV9wb3J0' +
  'X3Byb21wdCI6Iuivt+i+k+WFpei/nOerr+iKgueCueebkeWQrOerr+WPo++8iDEwMjQtNjU1MzXvvIzlm57ovabpu5jorqTv' +
  'vJoxODc2N++8iSIsIm5vZGVfYm9vdF9wcm9tcHQiOiLmmK/lkKborqnov5znq6/oioLngrnlvIDmnLrlkI7lnKjlvZPliY3n' +
  'lKjmiLfnmbvlvZXml7boh6rliqjlkI7lj7DlkK/liqjvvJ/vvIjlm57ovabpu5jorqTvvJrmmK/vvIzovpPlhaUgbiDku4Xm' +
  'nKzmrKHlkK/liqjkuI3orr7lvIDmnLroh6rlkK/vvIkiLCJub2RlX2Jvb3RfaGludCI6IuWPlua2iOW8gOacuuiHquWQr++8' +
  'muWIoOmZpOWQr+WKqOmhuSB7MH0iLCJub2RlX2NvbW1hbmRzIjoi5ZyoIFBvd2VyU2hlbGwg5Lit6YeN5paw5p+l55yL6YWN' +
  '5a+55Liy77yaezB9IC1QYWlyezF944CC5Y246L296IqC54K577yaezB9IC1Ob2RlVW5pbnN0YWxsezF9Iiwibm9kZV9zdGFy' +
  'dGVkIjoi6L+c56uv6IqC54K55bey5Zyo5ZCO5Y+w5ZCv5Yqo77yI56uv5Y+jIHswfe+8ieOAgiIsIm5vZGVfZmFpbGVkIjoi' +
  '6L+c56uv6IqC54K55pyq6IO95ZCv5Yqo77yM6K+35Y+M5Ye744CM5ZCv5Yqo6L+c56uv6IqC54K5LmJhdOOAjeafpeeci+mU' +
  'meivr+OAgiIsIm5vZGVfcGFpcl9mYWlsZWQiOiLml6Dms5XnlJ/miJDphY3lr7nkuLLvvIzor7fmo4Dmn6XoioLngrnlrono' +
  'o4Xnm67lvZXlkozphY3nva7jgIIiLCJub2RlX3BhaXJfY29weSI6IuW3suiHquWKqOWkjeWItuWIsOWJqui0tOadv++8jOS5' +
  'n+WPr+S7juS4iuaWueaJi+WKqOWkjeWItiIsIm5vZGVfcGFpcl93YWl0Ijoi6YWN5a+55Liy5bey5pi+56S65Zyo5LiK5pa5' +
  '44CC5aSN5Yi25a6M5q+V5ZCO6K+355u05o6l54K55Ye756qX5Y+j5Y+z5LiK6KeS5YWz6Zet77yM5oiW6L6T5YWlIGV4aXQg' +
  '5ZCO5Zue6L2m6YCA5Ye6IiwiYmF0X3N0b3Bfbm9kZSI6IuWBnOatoui/nOerr+iKgueCuS5iYXQiLCJub2RlX2FjY2VsZXJh' +
  'dG9yIjoi5Yqg6YCf5ZmoIiwibm9kZV9sYW5fcHJvbXB0Ijoi5pys5py65bGA5Z+f572RIElQ77yaezB977yI55u05o6l5Zue' +
  '6L2m56Gu6K6k77yb6Iul5pys5py65aSa572R5Y2h5oiW5qOA5rWL5LiN5YeG77yM5Y+v5pS55aGr5pys5py65YW25LuW572R' +
  '5Y2hIElQ77yJIiwibm9kZV9sYW5fbWlzc2luZyI6Iuivt+i+k+WFpeWxgOWfn+e9kSBJUHY0IOWcsOWdgCIsIm5vZGVfYnVp' +
  'bGQiOiLmraPlnKjmnoTlu7rov5znq6/oioLngrnigKYiLCJub2RlX3N1Yl90aXRsZSI6IuajgOa1i+WIsOacrOacuuW3sumD' +
  'qOe9sui/nOerr+i/kOihjOiKgueCue+8iGFneS10YXZlcm4tbm9kZe+8ie+8jOivt+mAieaLqeaTjeS9nO+8miIsIm5vZGVf' +
  'c3ViXzEiOiIgIDEpIOabtOaWsOeOsOaciei/nOerr+iKgueCue+8iOS/neeVmeWvhumSpeOAgeivgeS5puS4juerr+WPo++8' +
  'jOaegemAn+e8luivkemHjeWQr++8jOaOqOiNkO+8iSIsIm5vZGVfc3ViXzIiOiIgIDIpIOmHjeaWsOmFjee9ruW5tuimhueb' +
  'lumDqOe9su+8iOS/ruaUueerr+WPoyAvIOe7hOe9keaWueW8jyAvIOW8gOacuuiHquWQr++8iSIsIm5vZGVfc3ViXzMiOiIg' +
  'IDMpIOmHjeaWsOafpeeci+S4gOmUrumFjeWvueS4siIsIm5vZGVfc3ViXzQiOiIgIDQpIOWNuOi9vei/nOerr+iKgueCuSIs' +
  'Im5vZGVfc3ViX3Byb21wdCI6Iuivt+i+k+WFpSAxLzIvMy80IFvpu5jorqQgMV0iLCJub2RlX3N1Yl9pbnZhbGlkIjoi6Z2e' +
  '5rOV6YCJ5oup77yaezB977yI6K+36L6T5YWlIDHjgIEy44CBMyDmiJYgNO+8iSIsIm5vZGVfcG9ydF9zZWxmIjoi5qOA5rWL' +
  '5Yiw5pys5py65bey5pyJ6L+c56uv6IqC54K55q2j5Zyo5L2/55So56uv5Y+jIHswfe+8jOe7p+e7reWwhuiHquWKqOmHjeWQ' +
  'r+aOpeeuoeivpeerr+WPoyIsIm5vZGVfcG9ydF9jb25mbGljdF9vd25lciI6Iuerr+WPoyB7MH0g5bey6KKr5Y2g55So77yI' +
  '5Y2g55So6L+b56iL77yaezF977yJ77yM6K+35pu05o2i5YW25LuW56uv5Y+j5Y+344CCIiwibm9kZV91cGRhdGVfcm91dGVk' +
  'Ijoi5qOA5rWL5Yiw5b2T5YmN5Li75py65LuF6YOo572y5LqG6L+c56uv6L+Q6KGM6IqC54K577yI5pyq5a6J6KOFIFNpbGx5' +
  'VGF2ZXJuIOahpeaOpeaPkuS7tu+8ie+8jOiHquWKqOWIh+aNouS4uui/nOerr+iKgueCueaegemAn+abtOaWsC4uLiIsIm5v' +
  'ZGVfc3VtbWFyeV9iYW5uZXIiOiIgIOmHjeimgeS/oeaBr++8muS4gOmUrumFjeWvueS4suS4juW4uOeUqOeuoeeQhuWRveS7' +
  'pCAgIiwibm9kZV9idWlsZF9taXNzaW5nIjoi5pyq5om+5Yiw6L+c56uv6IqC54K557yW6K+R5Lqn54mp77yIezB977yJ77yM' +
  '5LuT5bqT55uu5b2V5Y+v6IO95bey6L+H5pyf5oiW5p6E5bu65pyq55Sf5oiQ6L6T5Ye677yM6K+35qOA5p+l5Luj56CB5ZCO' +
  '6YeN6K+V44CCIiwibm9kZV9mYWlsZWRfZGV0YWlsIjoi6L+c56uv6IqC54K55pyq6IO95ZCv5Yqo77yM6ZSZ6K+v5pGY6KaB' +
  '77yaezB9IiwiY2xpZW50X2hlbHAiOiIgIC1Ta2lwQWd5ICDku4Xlronoo4XphZLppoblrqLmiLfnq6/vvIzot7Pov4fmnKzm' +
  'nLogYWd5IOWuieijheS4jumqjOivge+8jOabtOaWsOayv+eUqOatpOmAieaLqeOAglxuICAtV2l0aEFneSAg5oGi5aSN5a6M' +
  '5pW05a6i5oi356uv5a6J6KOF77yM5a6J6KOF5oiW5aSN55So5pys5py6IGFneeOAgiIsImNsaWVudF9jb25mbGljdCI6IuS4' +
  'jeiDveWQjOaXtuaMh+WumiAtU2tpcEFneSDlkowgLVdpdGhBZ3njgIIiLCJjbGllbnRfZGVza3RvcF9lcnJvciI6IuahjOmd' +
  'ouaPkuS7tumDqOe9sumcgOimgeacrOacuiBhZ3nvvIwtU2tpcEFneSDku4XpgILnlKjkuo7phZLppoblrqLmiLfnq6/jgIIi' +
  'LCJjbGllbnRfZnVsbCI6IiAgMSkg5pys5py65a6J6KOFL+WkjeeUqCBhZ3kgQ0xJ77yI5a6M5pW05a6J6KOF77yM6buY6K6k' +
  '77yJIiwiY2xpZW50X3JlbW90ZSI6IiAgMikg5LuF6KOF6YWS6aaG5o6n5Yi25Y+w5o+S5Lu277yI6Lez6L+H5pys5py6IGFn' +
  'ee+8jOeUqOS6jui/nuaOpeW3sumDqOe9sueahOi/nOerr+i/kOihjOiKgueCue+8iSIsImNsaWVudF9wcm9tcHQiOiLor7fp' +
  'gInmi6nlronoo4XmlrnlvI8gW+Wbnui9puS9v+eUqCB7MH1dIiwiY2xpZW50X2ludmFsaWQiOiLor7fovpPlhaUgMSDmiJYg' +
  'MuOAgiIsImNsaWVudF9wcm9maWxlX2Vycm9yIjoi5peg5rOV6K+75Y+W5a6J6KOF5YGP5aW9IHswfe+8jOivt+ajgOafpeaW' +
  'h+S7tuaIluaMh+WumiAtU2tpcEFneSAvIC1XaXRoQWd544CCIiwiY2xpZW50X3ZlcnNpb25fZXJyb3IiOiJhZ3kgLS12ZXJz' +
  'aW9uIOaJp+ihjOWksei0pe+8iOmAgOWHuueggSB7MH3vvInjgIIiLCJjbGllbnRfZmFsbGJhY2siOiLmmK/lkKbot7Pov4fm' +
  'nKzmnLogYWd577yM5pS55Li657qv6L+c56uv5a6i5oi356uv5qih5byP57un57ut5a6J6KOF77yfW3kvTl0iLCJjbGllbnRf' +
  'YWd5X2Vycm9yIjoiezB9IOS7hei/nuaOpei/nOerr+iKgueCueWPr+i/veWKoCAtU2tpcEFneeOAgiIsImNsaWVudF9za2lw' +
  'X2Rlc2t0b3AiOiLnuq/ov5znq6/mm7TmlrDmqKHlvI/lt7Lot7Pov4fmoYzpnaLmj5Lku7bpg6jnvbLvvIzku4Xmm7TmlrDp' +
  'hZLppobmj5Lku7bjgIIiLCJjbGllbnRfcGFpciI6IuaJk+W8gOmFkummhiDihpIg5o6n5Yi25Y+wIOKGkiDmjqfliLbkuK3l' +
  'v4PvvIzngrnlh7vjgIwrIOa3u+WKoOi/nOerr+iKgueCueOAje+8jOeymOi0tOi/nOerr+iKgueCueaPkOS+m+eahCBhZ3kt' +
  'bm9kZTovL3YxLy4uLiDphY3lr7nkuLLjgIIiLCJjbGllbnRfZHVwbGljYXRlX3VpIjoi5qOA5rWL5Yiw6YeN5aSNIFVJIOWJ' +
  'r+acrO+8jOaXoOazleehruiupOWuieijheS9jee9ru+8jOivt+aJi+WKqOa4heeQhu+8mnswfSDlkowgezF9IiwiY2xpZW50' +
  'X3Jlc3RvcmUiOiIgIDEpIOacrOacuuWuieijhS/lpI3nlKggYWd5IENMSe+8iOaBouWkjeWujOaVtOWuieijhe+8iSIsImV4' +
  'dF9jZmdfd2lsbF9lbmFibGUiOiLlt7Lnoa7orqTvvJrpg6jnvbLlrozmiJDlkI7lsIboh6rliqjlpIfku70gY29uZmlnLnlh' +
  'bWwg5bm25byA5ZCvIGVuYWJsZVNlcnZlclBsdWdpbnM6IHRydWXjgIIiLCJleHRfcmVzdGFydF9wcm9tcHQiOiLmo4DmtYvl' +
  'iLDor6UgU2lsbHlUYXZlcm7vvIjnq6/lj6MgezB977yJ5q2j5Zyo6L+Q6KGM77yM5piv5ZCm55Sx6ISa5pys5biu5oKo6YeN' +
  '5ZCv5Lul56uL5Y2z55Sf5pWI77yfW1kvbl0iLCJleHRfcmVzdGFydF9vayI6IuW3suS4uuaCqOmHjeWQryBTaWxseVRhdmVy' +
  'bu+8iGh0dHA6Ly8xMjcuMC4wLjE6ezB9L++8ie+8jOivt+WIt+aWsOa1j+iniOWZqOOAgiIsImV4dF9yZXN0YXJ0X3NraXBw' +
  'ZWQiOiLlt7Lot7Pov4foh6rliqjph43lkK/vvIzor7fmiYvliqjph43lkK8gU2lsbHlUYXZlcm4g5bm25Yi35paw5rWP6KeI' +
  '5Zmo44CCIiwic3RfY3VycmVudCI6IuW9k+WJjeebruW9lSIsInN0X3Byb2Nlc3MiOiLov5DooYzkuK0iLCJzdF9oaXN0b3J5' +
  'Ijoi5Y6G5Y+y6K6w5b2VIiwic3Rfc2NyaXB0Ijoi6ISa5pys55uu5b2VIiwic3Rfc2hvcnRjdXQiOiLlv6vmjbfmlrnlvI8i' +
  'LCJzdF9zY2FuIjoi55uu5b2V5omr5o+PIiwic3RfYnJvd3NlIjoi6K+36YCJ5oupIFNpbGx5VGF2ZXJuIOagueebruW9lSIs' +
  'InN0X2Jyb3dzZV9vcHRpb24iOiIgIEIpIOW8ueWHuueql+WPo+mAieaLqeaWh+S7tuWkuSIsInN0X2Jyb3dzZV9wcm9tcHQi' +
  'OiLmjIkgQiDlvLnlh7rnqpflj6PpgInmi6nmlofku7blpLnvvIzmiJbmjIkgMCDmiYvliqjovpPlhaXot6/lvoQgW+m7mOiu' +
  'pCBCXSIsInN0X2Jyb3dzZV9lcnJvciI6IuaXoOazleaJk+W8gOmAieaLqeeql+WPo++8jOivt+aUueeUqOe8luWPt+aIluaJ' +
  'i+WKqOi+k+WFpeOAgiIsInN0X21hbmFnZWQiOiLkuI3og73lsIbmiZjnrqHphZLppobkvZzkuLrlpJbpg6jphZLppobmjqXl' +
  'haXjgIIiLCJleHRfbGlua19lcnJvciI6IuaXoOazleehruiupOebruW9lemTvuaOpeeahOWunumZhei3r+W+hOOAgiIsImxv' +
  'Y2tfcmVwYWlyZWQiOiLlt7Lov5jljp8gbnBtIOiHquWKqOihpeWFpeeahOagueWMhSBsaWNlbnNlIOWtl+aute+8iHBhY2th' +
  'Z2UtbG9jay5qc29u77yJ44CCIiwicHVsbF9mYWlsZWQiOiJnaXQgcHVsbCAtLWZmLW9ubHkg5aSx6LSl77yM5pu05paw5bey' +
  '5Lit5q2i44CC6K+35qOA5p+l5pys5Zyw5L+u5pS544CB5YiG5pSv54q25oCB5oiW572R57uc6L+e5o6l44CCIiwiZGVwc19m' +
  'YWlsZWQiOiJucG0g5L6d6LWW5a6J6KOF5aSx6LSl77yIZXhpdD17MH3vvInjgIIiLCJ1cGRhdGVfY2hlY2tfdW5rbm93biI6' +
  'IuacquiDveiOt+WPlui/nOeoi+eJiOacrOOAgkdpdCDku5PlupPlv4Xpobvmi4nlj5bmiJDlip/lkI7miY3kvJrmnoTlu7rj' +
  'gIIiLCJ1cGRhdGVfcmV0cnkiOiLmmK/lkKbnu6fnu63lsJ3or5Xmm7TmlrDvvJ9bWS9uXSIsImV4dF90eXBlX3RpdGxlIjoi' +
  '6K+36YCJ5oup6KaB5o6l5YWl55qE546w5pyJ6YWS6aaG57G75Z6L77yaIiwiZXh0X3R5cGVfb3B0MSI6IiAgMSkgU2lsbHlU' +
  'YXZlcm7vvIjljp/niYjphZLppobvvIkiLCJleHRfdHlwZV9vcHQyIjoiICAyKSBUYXVyaVRhdmVybu+8iFRUIOmFkummhu+8' +
  'iSIsImV4dF90eXBlX3Byb21wdCI6Iuivt+i+k+WFpee8luWPtyBbMS8y77yM6buY6K6kIDFdIiwiZXh0X3R5cGVfaW52YWxp' +
  'ZCI6IuaXoOaViOeahOmFkummhuexu+Wei+mAiemhue+8mnswfe+8iOivt+i+k+WFpSAxIOaIliAy77yJIiwidHRfc2Nhbm5p' +
  'bmciOiLmraPlnKjoh6rliqjmjqLmtYvmnKzmnLrlt7Llronoo4XnmoQgVGF1cmlUYXZlcm7vvIh0YXVyaXRhdmVybi5leGXv' +
  'vIkuLi4iLCJ0dF9mb3VuZF90aXRsZSI6IuajgOa1i+WIsOS7peS4i+acrOacuiBUYXVyaVRhdmVybiDnqIvluo/vvJoiLCJ0' +
  'dF9mb3VuZF9tYW51YWwiOiIgIDApIOaJi+WKqOi+k+WFpSB0YXVyaXRhdmVybi5leGUg6Lev5b6E77yI5oiW5omA5Zyo55uu' +
  '5b2V77yJIiwidHRfYnJvd3NlX29wdGlvbiI6IiAgQikg5by55Ye657O757uf56qX5Y+j6YCJ5oupIHRhdXJpdGF2ZXJuLmV4' +
  'ZSIsInR0X2Jyb3dzZV90aXRsZSI6Iuivt+mAieaLqSBUYXVyaVRhdmVybiDkuLvnqIvluo/vvIh0YXVyaXRhdmVybi5leGXv' +
  'vIkiLCJ0dF9icm93c2VfcHJvbXB0Ijoi5oyJ5Zue6L2m55u05o6l5by55Ye656qX5Y+j6YCJ5oupIHRhdXJpdGF2ZXJuLmV4' +
  'Ze+8jOaIlui+k+WFpSAwIOaJi+WKqOeymOi0tOi3r+W+hCBbQi8w77yM6buY6K6kIEJdIiwidHRfY2hvb3NlX3Byb21wdCI6' +
  'Iuivt+mAieaLqeimgeaOpeWFpeeahCBUYXVyaVRhdmVybiDnvJblj7fvvIjmiJbmjIkgQiDmtY/op4jmlofku7bvvIlb6buY' +
  '6K6kIDFdIiwidHRfY2hvb3NlX2ludmFsaWQiOiLml6DmlYjpgInmi6nvvJp7MH0iLCJ0dF9ub3RfZm91bmRfYXV0byI6Iuac' +
  'quiHquWKqOaOoua1i+WIsOacrOacuiBUYXVyaVRhdmVybuOAgiIsInR0X25vbl9pbnRlcmFjdGl2ZV9uZWVkIjoi6Z2e5Lqk' +
  '5LqSIHRhdXJpdGF2ZXJuIOaooeW8j+mcgOimgemAmui/hyAtVHRFeGUgPHRhdXJpdGF2ZXJuLmV4Zei3r+W+hD4g5oyH5a6a' +
  '56iL5bqP5L2N572u77yI5pyq6Ieq5Yqo5a6a5L2N5Yiw5ZSv5LiAIFRUIOeoi+W6j++8ieOAgiIsInR0X2F1dG9fcGlja2Vk' +
  'Ijoi5bey6Ieq5Yqo5a6a5L2N5Yiw5ZSv5LiA55qEIFRhdXJpVGF2ZXJu77yaezB9IiwidHRfaW5wdXRfcHJvbXB0Ijoi6K+3' +
  '6L6T5YWl77yI5oiW55u05o6l5ouW5YWl77yJdGF1cml0YXZlcm4uZXhlIOeahOWujOaVtOi3r+W+hO+8jOaIluWug+aJgOWc' +
  'qOeahOaWh+S7tuWkuei3r+W+hCIsInR0X2V4ZV9taXNzaW5nIjoi5pyq5om+5Yiw5pyJ5pWI55qEIFRhdXJpVGF2ZXJuIOWP' +
  'r+aJp+ihjOaWh+S7tu+8mnswfe+8iOivt+mAieaLqSB0YXVyaXRhdmVybi5leGUg5oiW5YyF5ZCr5a6D55qE55uu5b2V77yJ' +
  '44CCIiwidHRfcG9ydF9zaGlmdGVkIjoi6buY6K6k56uv5Y+jIDE4NzY3IOW3suiiq+WNoOeUqO+8jOW3suiHquWKqOmhuuW7' +
  'tuaOqOiNkOepuumXsuerr+WPo++8mnswfSIsInR0X3BvcnRfcHJvbXB0Ijoi6K+36L6T5YWl5pys5py66IqC54K555uR5ZCs' +
  '56uv5Y+jIFsxMDI0LTY1NTM177yM5Zue6L2m6buY6K6kIHswfV0iLCJ0dF9uZXRfdGl0bGUiOiLor7fpgInmi6nmnKzmnLro' +
  'ioLngrnorr/pl67ojIPlm7TvvJoiLCJ0dF9uZXRfb3B0MSI6IiAgMSkg5LuF5pys5py6IFRhdXJpVGF2ZXJuIOS9v+eUqO+8' +
  'iOebkeWQrCAxMjcuMC4wLjHvvIzmjqjojZDvvIzml6DpnIDphY3nva7pmLLngavlopnvvIkiLCJ0dF9uZXRfb3B0MiI6IiAg' +
  'Mikg5pys5py6ICsg5bGA5Z+f572R5omL5py6IFRUIOWFseeUqO+8iOebkeWQrCAwLjAuMC4w77yM6Ieq5Yqo5qOA5rWL5bGA' +
  '5Z+f572RIElQ77yJIiwidHRfbmV0X3Byb21wdCI6Iuivt+mAieaLqeiuv+mXruiMg+WbtCBbMS8y77yM6buY6K6kIDFdIiwi' +
  'dHRfbmV0X2ludmFsaWQiOiLml6DmlYjnmoTorr/pl67ojIPlm7TpgInpobnvvJp7MH3vvIjor7fovpPlhaUgMSDmiJYgMu+8' +
  'iSIsInR0X2V4dF9pbnN0YWxsaW5nIjoi5q2j5Zyo5bCGIFRUIOWJjeerr+aJqeWxleWuieijheWIsO+8mnswfSIsInR0X2V4' +
  'dF9pbnN0YWxsZWQiOiJUVCDliY3nq6/mianlsZXlt7LlsLHkvY3vvJp7MH0iLCJ0dF9leHRfbWlzc2luZ19kaXN0Ijoi5p6E' +
  '5bu65Lqn54mp57y65aSx77yIZGlzdFxcdHQtdWktZXh0ZW5zaW9uXFx7MH3vvInvvIzor7fph43mlrDmnoTlu7rlkI7ph43o' +
  'r5XjgIIiLCJ0dF9iYXRfbmFtZSI6IuWQr+WKqFRhdXJpVGF2ZXJuKOWQq0FHWSkuYmF0IiwidHRfcGFpcl9iYXRfbmFtZSI6' +
  'Iuafpeeci0FHWemFjeWvueS4si5iYXQiLCJ0dF9sYXVuY2hlcl9vayI6IuW3sueUn+aIkOiBlOWKqOWQr+WKqOiEmuacrO+8' +
  'iOmdmem7mOS8tOmaj+WQr+WKqOiKgueCue+8jOWFs+mXrSBUVCDml7boh6rliqjpgIDlh7rvvInvvJp7MH0iLCJ0dF9wYWly' +
  'X2JhdF9vayI6IuW3sueUn+aIkOmFjeWvueS4suW/q+aNt+afpeeci+iEmuacrO+8iOW/mOS6huWkjeWItumaj+aXtuWPjOWH' +
  'u++8ie+8mnswfSIsInR0X2RvbmVfMSI6IjEuIOWPjOWHuyBUYXVyaVRhdmVybiDnm67lvZXvvIjmiJbmj5Lku7bnm67lvZXv' +
  'vInkuK3nmoTjgIzlkK/liqhUYXVyaVRhdmVybijlkKtBR1kpLmJhdOOAjeWNs+WPr+mdmem7mOS8tOmaj+aLiei1t+acrOac' +
  'uuiKgueCueW5tuaJk+W8gCBUVO+8iOWFs+mXrSBUVCDml7boioLngrnoh6rliqjpgIDlh7rvvJvlpoLpnIDmlL7liLDmoYzp' +
  'naLlj6/oh6rooYzmi5blh7rlv6vmjbfmlrnlvI/vvInjgIIiLCJ0dF9kb25lXzIiOiIyLiDpppbmrKHov5vlhaUgVFQg5ZCO' +
  '77yM54K55Ye754q25oCB5qCPL+aJqeWxleS4reeahCBBR1kg5o6n5Yi25Y+w77yM55u05o6lIEN0cmwrViDnspjotLTkuIvm' +
  'lrnphY3lr7nkuLLjgIzkv53lrZjlubblkK/nlKjjgI3vvIzlho3ngrnjgIznvZHpobXnmbvlvZXjgI3mjojmnYPkuIDmrKEg' +
  'R29vZ2xlIOi0puWPt+WNs+WPr+W8gOiBiuOAgiIsInR0X2RvbmVfMyI6IjMuIOWmguaenOW/mOS6huWkjeWItumFjeWvueS4' +
  'su+8jOmaj+aXtuWPjOWHu+OAjOafpeeci0FHWemFjeWvueS4si5iYXTjgI3ph43mlrDojrflj5blubblpI3liLbliLDliaro' +
  'tLTmnb/jgIIiLCJ0dF9kb25lX2VuZHBvaW50Ijoi5pys5py66IqC54K555uR5ZCs5Zyw5Z2A77yaezB977yI56uv5Y+j77ya' +
  'ezF977yJIiwidHRfdXBkYXRlX3N5bmMiOiLmo4DmtYvliLDlt7LmjqXlhaXnmoQgVGF1cmlUYXZlcm7vvIzmraPlnKjlkIzm' +
  'raXmnIDmlrDliY3nq6/mianlsZXkuI7lkK/liqjlmajvvJp7MH0iLCJ0dF91cGRhdGVfb2siOiLlt7LlrozmiJAgVGF1cmlU' +
  'YXZlcm4g5YmN56uv5omp5bGV5LiO5Ly06ZqP5ZCv5Yqo5Zmo5pu05paw77yI6K+36YeN5ZCvIFRUIOeUn+aViO+8ieOAgiIs' +
  'InR0X3BvcnRfZXJyIjoi5pys5py66IqC54K556uv5Y+j6Z2e5rOV77yaezB977yI6K+36L6T5YWlIDEwMjQuLjY1NTM1IOaV' +
  'tOaVsO+8ieOAgiIsInR0X25ldF91bnN1cHBvcnRlZCI6IlRhdXJpVGF2ZXJuIOS8tOmaj+aooeW8j+S7heaUr+aMgSBsb2Nh' +
  'bCDmiJYgbGFu77yI5LiN5pSv5oyBIHswfe+8ieOAguWmgumcgOWFrOe9kSBIVFRQUyDmiJbni6znq4vpg6jnvbLvvIzor7fm' +
  'lLnnlKjoj5zljZUgNO+8iC1Ob2RlTW9kZe+8ieOAgiIsInR0X3BhaXJfbm9uaW50ZXJhY3RpdmUiOiLpnZ7kuqTkupLmqKHl' +
  'vI/kuI3ovpPlh7rphY3lr7nkuLLliLDml6Xlv5fvvJvor7flj4zlh7vjgIzmn6XnnItBR1nphY3lr7nkuLIuYmF044CN5oiW' +
  '5Zyo5Lqk5LqS57uI56uv6L+Q6KGMIC1QYWlyIOafpeeci+W5tuWkjeWItuOAgiIsInR0X2V4dF91bmluc3Rfc2tpcCI6Iui3' +
  's+i/h+a4heeQhiBUYXVyaVRhdmVybiDmianlsZXnm67lvZXvvIjot6/lvoTmnKrpgJrov4flvZLlsZ7moKHpqozmiJbpnZ7m' +
  'nKzlronoo4XlmajnrqHnkIbvvInvvJp7MH0iLCJ0dF9leHRfcHJvZmlsZV9pbnZhbGlkIjoi5qOA5rWL5Yiw5o2f5Z2P5oiW' +
  '5peg5pWI55qEIHR0LWxhdW5jaGVyLmpzb27vvIzlt7Lot7Pov4foh6rliqjmuIXnkIYgVGF1cmlUYXZlcm4g5omp5bGV55uu' +
  '5b2V77yM6K+35omL5bel5qC45p+l44CCIiwidHRfZXh0X25vbmVtcHR5X2tlZXAiOiLlt7Lnp7vpmaTmnKzlronoo4Xlmajm' +
  'iZjnrqHmlofku7bvvIzkvYbnm67lvZXkuK3ku43mnInlhbbku5bmlofku7blm6DmraTkv53nlZnnm67lvZXvvJp7MH0iLCJ0' +
  'dF91cGRhdGVfbm9kZV9ydW5uaW5nIjoi5qOA5rWL5Yiw5Ly06ZqP6L+c56uv6IqC54K55LuN5Zyo6L+Q6KGM77yM6K+35YWz' +
  '6ZetIFRhdXJpVGF2ZXJuIOWQjumHjeaWsOmAmui/h+OAjOWQr+WKqFRhdXJpVGF2ZXJuKOWQq0FHWSkuYmF044CN5ZCv5Yqo' +
  '77yM5Lul5Yqg6L295paw54mI6IqC54K55LiO5omp5bGV44CCIiwidHRfZXhlX2NvbmZpcm1fb3RoZXIiOiLmiYDpgInnqIvl' +
  'uo/lkI3kuLogezB977yI6Z2eIHRhdXJpdGF2ZXJuLmV4Ze+8ie+8jOehruiupOi/meaYryBUYXVyaVRhdmVybiDkuLvnqIvl' +
  'uo/lkJfvvJ9beS9OXSIsIm5vZGVfcGFpcl9tZXRhX2VyciI6IuS/neWtmOiKgueCuemFjeWvueWFg+aVsOaNruWksei0pe+8' +
  'iGV4aXQ9ezB977yJ77yM6K+35qOA5p+l6IqC54K55p6E5bu65Lqn54mp5LiO5pWw5o2u55uu5b2V5p2D6ZmQ44CCIiwidHRf' +
  'cGFpcl9yZXRyeV9oaW50Ijoi5pyq6IO955Sf5oiQ6YWN5a+55Liy77yM6K+356iN5ZCO5Y+M5Ye744CM5p+l55yLQUdZ6YWN' +
  '5a+55LiyLmJhdOOAjeaIlui/kOihjCAtUGFpciDph43or5XjgIIiLCJiYXRfc3Rfb2siOiLlt7LlnKjphZLppobnm67lvZXn' +
  'lJ/miJDlkK/liqjohJrmnKzvvIjlpoLpnIDmoYzpnaLlv6vmjbfmlrnlvI/lj6/oh6rooYzmi5blh7rvvInvvJp7MH0iLCJ0' +
  'dF9kaXJfcmVhZG9ubHlfd2FybiI6IlRhdXJpVGF2ZXJuIOeoi+W6j+ebruW9leaXoOWGmeadg+mZkO+8iHswfe+8ie+8jOWQ' +
  'r+WKqOS4jumFjeWvueiEmuacrOW3suS/neWtmOWcqOaPkuS7tuebruW9le+8mnsxfSIsInVwZGF0ZV92ZXJfZGVwbG95ZWRf' +
  'dHQiOiLlvZPliY3lt7Lpg6jnvbLniYjmnKzvvIhUYXVyaVRhdmVybu+8ie+8mnZ7MH0iLCJsYXVuY2hlcl9rZWVwIjoi5bey' +
  '5L+d55WZ5ZCM5ZCN5paH5Lu244CB55uu5b2V5oiW6ZO+5o6l77yM5pyq6KaG55uW5ZCv5Yqo5Zmo77yaezB9IiwicmVwb19r' +
  'ZWVwIjoi5a6J6KOF55uu5b2V5ZCr5Y+X5L+d5oqk5pWw5o2u44CB5L6/5pC6IFRUIOaIluacquaJmOeuoeeahOWQr+WKqOWZ' +
  'qO+8jOW3sui3s+i/h+aVtOS7k+WIoOmZpO+8jOS7hea4heeQhuaJmOeuoeaWh+S7tuOAguivt+S/neeVmeebuOWFs+i3r+W+' +
  'hOiusOW9le+8mnswfSIsImJhdF9uYW1lX2xvY2FsIjoi5ZCv5Yqo5pys5py66IqC54K5LmJhdCIsImJhdF9zdG9wX2xvY2Fs' +
  'Ijoi5YGc5q2i5pys5py66IqC54K5LmJhdCIsImJhdF9sb2NhbF9taXNzaW5nIjoi5om+5LiN5YiwIGRpc3RcXGxvY2FsLW5v' +
  'ZGVcXGluZGV4Lm1qc++8jOivt+WFiOi/kOihjCBucG0gcnVuIGJ1aWxkIOaIlumHjeaWsOWuieijheOAgiIsImJhdF9sb2Nh' +
  'bF9mb3JjZSI6IuS7jeimgeW8uuWItuWBnOatouacrOacuuiKgueCueWQl++8n1t5L05dIn0='
)
$script:M = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($script:AgyZhB64)) | ConvertFrom-Json

function Format-Msg {
  param(
    [string]$Template,
    [object[]]$Values = @()
  )
  if ($Values.Count -eq 0) { return $Template }
  return [string]::Format($Template, $Values)
}

function Write-SafeHost {
  param(
    [string]$Text = '',
    [string]$Color = ''
  )
  try {
    if ($Color -and -not [Console]::IsOutputRedirected) {
      Write-Host $Text -ForegroundColor $Color
    } else {
      Write-Host $Text
    }
  } catch {
    [Console]::Out.WriteLine($Text)
  }
}

function Write-Step {
  param([string]$Message)
  Write-SafeHost -Text "[agy-setup] $Message" -Color 'Cyan'
}

function Write-Ok {
  param([string]$Message)
  Write-SafeHost -Text "[agy-setup] [OK] $Message" -Color 'Green'
}

function Write-WarnLine {
  param([string]$Message)
  Write-SafeHost -Text "[agy-setup] $($script:M.warn_prefix) $Message" -Color 'Yellow'
}

function Get-ManagedPluginDataDir {
  return (Join-Path $env:USERPROFILE '.gemini\antigravity\plugin_data\antigravity-tavern-plugin')
}

function Get-CliPluginDataDir {
  return (Join-Path $env:USERPROFILE '.gemini\antigravity-cli\plugin_data\antigravity-tavern-plugin')
}

function Get-GlobalPluginDir {
  return (Join-Path $env:USERPROFILE '.gemini\config\plugins\antigravity-tavern-plugin')
}

function Get-ExternalRegistryFile {
  return (Join-Path (Get-ManagedPluginDataDir) 'external-st-roots.txt')
}

function Resolve-ClientMode {
  param([string]$ExplicitMode, [bool]$Prompt = $false)
  if ($ExplicitMode) { return $ExplicitMode }
  $mode = 'full'
  $file = Join-Path (Get-ManagedPluginDataDir) 'install-profile.json'
  if (Test-Path -LiteralPath $file -PathType Leaf) {
    try {
      $profileData = [IO.File]::ReadAllText($file, [Text.Encoding]::UTF8) | ConvertFrom-Json
      if ($profileData.schemaVersion -isnot [long] -and $profileData.schemaVersion -isnot [int]) { throw 'Invalid schema' }
      if ($profileData.schemaVersion -ne 1 -or $profileData.clientMode -isnot [string] -or $profileData.clientMode -cnotin @('full', 'remote-only')) {
        throw 'Invalid install profile'
      }
      $mode = $profileData.clientMode
    } catch {
      throw (Format-Msg $script:M.client_profile_error @($file))
    }
  }
  if ($Prompt) {
    $default = if ($mode -eq 'remote-only') { 2 } else { 1 }
    if ($default -eq 2) {
      Write-Host $script:M.client_restore
    } else {
      Write-Host $script:M.client_full
    }
    Write-Host $script:M.client_remote
    $choice = (Read-Host (Format-Msg $script:M.client_prompt @($default))).Trim()
    switch ($choice) {
      ''  { return $mode }
      '1' { return 'full' }
      '2' { return 'remote-only' }
      default { throw $script:M.client_invalid }
    }
  }
  return $mode
}

function Save-InstallProfile {
  param([ValidateSet('full', 'remote-only')][string]$ClientMode)
  $dir = Get-ManagedPluginDataDir
  [void][IO.Directory]::CreateDirectory($dir)
  $file = Join-Path $dir 'install-profile.json'
  $tmp = $file + '.' + [Guid]::NewGuid().ToString('N')
  try {
    $json = [ordered]@{ schemaVersion = 1; clientMode = $ClientMode } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($tmp, $json, [Text.UTF8Encoding]::new($false))
    if ([IO.File]::Exists($file)) {
      [IO.File]::Replace($tmp, $file, [NullString]::Value)
    } else {
      [IO.File]::Move($tmp, $file)
    }
  } finally {
    if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) }
  }
}

function Refresh-SessionPath {
  $parts = New-Object System.Collections.Generic.List[string]
  foreach ($scope in @('Machine', 'User')) {
    $raw = [Environment]::GetEnvironmentVariable('Path', $scope)
    if (-not [string]::IsNullOrWhiteSpace($raw)) {
      foreach ($item in ($raw -split ';')) {
        $trimmed = $item.Trim()
        if ($trimmed -and -not $parts.Contains($trimmed)) {
          $parts.Add($trimmed)
        }
      }
    }
  }

  $extraDirs = @(
    (Join-Path $env:ProgramFiles 'nodejs'),
    (Join-Path $env:ProgramFiles 'Git\cmd'),
    (Join-Path $env:LOCALAPPDATA 'agy\bin')
  )
  foreach ($dir in $extraDirs) {
    if ($dir -and (Test-Path -LiteralPath $dir) -and -not $parts.Contains($dir)) {
      $parts.Add($dir)
    }
  }

  $env:PATH = ($parts -join ';')
}

function Get-NodeMajorVersion {
  $cmd = Get-Command 'node.exe' -ErrorAction SilentlyContinue
  if (-not $cmd) { $cmd = Get-Command 'node' -ErrorAction SilentlyContinue }
  if (-not $cmd) { return 0 }
  try {
    $ver = (& $cmd.Source -v 2>$null).Trim()
    if ($ver -match '^v?(\d+)\.') {
      return [int]$Matches[1]
    }
  } catch {
    return 0
  }
  return 0
}

function Get-SetupWebParams {
  # Windows PowerShell 5.1 ignores the proxy environment used by git/npm.
  $proxyUrl = $env:HTTPS_PROXY
  if (-not $proxyUrl) { $proxyUrl = $env:HTTP_PROXY }
  if ($proxyUrl) { return @{ Proxy = $proxyUrl } }
  return @{}
}

function Test-SetupAdministrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-SetupArchitecture {
  if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { return 'arm64' }
  try {
    if ([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -eq 'Arm64') { return 'arm64' }
  } catch {
    # Older .NET Framework releases only expose the environment variables.
  }
  return 'x64'
}

function Ensure-NodeJs {
  Refresh-SessionPath
  $major = Get-NodeMajorVersion
  if ($major -ge 20) {
    Write-Ok (Format-Msg $script:M.node_ok @($major))
    return
  }

  Write-Step $script:M.node_installing
  $webParams = Get-SetupWebParams
  $indexJson = Invoke-RestMethod @webParams -Uri 'https://nodejs.org/dist/index.json'
  $ltsEntry = $indexJson | Where-Object { $_.lts } | Select-Object -First 1
  if (-not $ltsEntry -or -not $ltsEntry.version) {
    throw $script:M.node_parse_err
  }
  $ltsVer = [string]$ltsEntry.version
  $arch = Get-SetupArchitecture
  $msiPath = Join-Path $env:TEMP "node-$ltsVer-$arch.msi"
  $msiUrl = "https://nodejs.org/dist/$ltsVer/node-$ltsVer-$arch.msi"
  Write-Step (Format-Msg $script:M.node_downloading @($ltsVer))
  Invoke-WebRequest @webParams -Uri $msiUrl -OutFile $msiPath -UseBasicParsing
  Write-Step (Format-Msg $script:M.node_msi_running @($ltsVer))
  $msiOptions = @{}
  if (-not (Test-SetupAdministrator)) {
    Write-Step 'Approve the Windows UAC prompt to install Node.js as administrator.'
    $msiOptions.Verb = 'RunAs'
  }
  try {
    $proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList "/i `"$msiPath`" /qn /norestart" -Wait -PassThru @msiOptions -ErrorAction Stop
  } catch {
    throw "Node.js installer could not start. Check UAC approval and retry. $($_.Exception.Message)"
  }
  if ($proc.ExitCode -ne 0 -and $proc.ExitCode -ne 3010) {
    throw (Format-Msg $script:M.node_msi_err @($proc.ExitCode))
  }
  Remove-Item -LiteralPath $msiPath -Force -ErrorAction SilentlyContinue
  Refresh-SessionPath

  $afterMajor = Get-NodeMajorVersion
  if ($afterMajor -lt 20) {
    throw (Format-Msg $script:M.node_after_err @($afterMajor))
  }
  Write-Ok (Format-Msg $script:M.node_done @($ltsVer))
}

function Ensure-Git {
  Refresh-SessionPath
  if (Get-Command 'git.exe' -ErrorAction SilentlyContinue) {
    $gitVer = (& git.exe --version 2>$null).Trim()
    Write-Ok (Format-Msg $script:M.git_ok @($gitVer))
    return
  }

  Write-Step $script:M.git_fetching
  $webParams = Get-SetupWebParams
  $release = Invoke-RestMethod @webParams -Uri 'https://api.github.com/repos/git-for-windows/git/releases/latest'
  $assets = @($release.assets)
  $asset = $null
  if ((Get-SetupArchitecture) -eq 'arm64') {
    $asset = $assets | Where-Object { $_.name -match '^Git-.*-arm64\.exe$' -and $_.browser_download_url } | Select-Object -First 1
  }
  if (-not $asset) {
    $asset = $assets | Where-Object { $_.name -match '^Git-.*-64-bit\.exe$' } | Select-Object -First 1
  }
  if (-not $asset -or -not $asset.browser_download_url) {
    throw $script:M.git_parse_err
  }
  $setupPath = Join-Path $env:TEMP 'git-for-windows-setup.exe'
  Write-Step (Format-Msg $script:M.git_downloading @($asset.name))
  Invoke-WebRequest @webParams -Uri $asset.browser_download_url -OutFile $setupPath -UseBasicParsing
  Write-Step $script:M.git_installing
  $proc = Start-Process -FilePath $setupPath -ArgumentList '/VERYSILENT /NORESTART' -Wait -PassThru
  if ($proc.ExitCode -ne 0) {
    throw (Format-Msg $script:M.git_err @($proc.ExitCode))
  }
  Remove-Item -LiteralPath $setupPath -Force -ErrorAction SilentlyContinue
  Refresh-SessionPath

  if (-not (Get-Command 'git.exe' -ErrorAction SilentlyContinue)) {
    throw $script:M.git_after_err
  }
  Write-Ok $script:M.git_done
}

function Find-AgyExecutable {
  Refresh-SessionPath
  $localExe = Join-Path $env:LOCALAPPDATA 'agy\bin\agy.exe'
  if (Test-Path -LiteralPath $localExe) { return $localExe }
  $cmdExe = Get-Command 'agy.exe' -ErrorAction SilentlyContinue
  if ($cmdExe) { return $cmdExe.Source }
  $cmdAny = Get-Command 'agy' -ErrorAction SilentlyContinue
  if ($cmdAny) { return $cmdAny.Source }
  return $null
}

function Get-AgyVersion {
  param([string]$AgyBin)
  # Windows PowerShell 5.1 can turn redirected stderr warnings into terminating errors.
  $previousPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = 'Continue'
    $lines = @(& $AgyBin --version 2>$null)
  } finally {
    $ErrorActionPreference = $previousPreference
  }
  if ($LASTEXITCODE -ne 0) { throw (Format-Msg $script:M.client_version_error @($LASTEXITCODE)) }
  foreach ($line in $lines) {
    if (-not [string]::IsNullOrWhiteSpace($line)) { return $line.Trim() }
  }
  return ''
}

function Ensure-AgyCli {
  $agyBin = Find-AgyExecutable
  if ($agyBin) {
    $ver = Get-AgyVersion $agyBin
    Write-Ok (Format-Msg $script:M.agy_ok @($ver))
    return $agyBin
  }

  Write-Step $script:M.agy_installing
  $installer = Join-Path ([IO.Path]::GetTempPath()) ('agy-install-' + [Guid]::NewGuid().ToString('N') + '.ps1')
  try {
    $webParams = Get-SetupWebParams
    Invoke-WebRequest @webParams -UseBasicParsing -Uri 'https://antigravity.google/cli/install.ps1' -OutFile $installer
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer
    if ($LASTEXITCODE -ne 0) { throw $script:M.agy_after_err }
  } finally {
    Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
  }
  Refresh-SessionPath

  $agyBin = Find-AgyExecutable
  if (-not $agyBin) {
    throw $script:M.agy_after_err
  }
  $ver = Get-AgyVersion $agyBin
  Write-Ok (Format-Msg $script:M.agy_done @($ver))
  return $agyBin
}

function Ensure-ClientAgy {
  param([string]$ClientMode, [bool]$Interactive)
  if ($ClientMode -eq 'remote-only') { return $ClientMode }
  try {
    Ensure-AgyCli | Out-Null
    return 'full'
  } catch {
    $reason = $_.Exception.Message
    if ($Interactive) {
      Write-WarnLine $reason
      if ((Read-Host $script:M.client_fallback).Trim() -match '^(?i)y(es)?$') {
        return 'remote-only'
      }
    }
    throw (Format-Msg $script:M.client_agy_error @($reason))
  }
}

function Test-AntigravityDesktopInstalled {
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\Antigravity'),
    (Join-Path $env:LOCALAPPDATA 'Antigravity'),
    (Join-Path $env:ProgramFiles 'Antigravity')
  )
  foreach ($dir in $candidates) {
    if ($dir -and (Test-Path -LiteralPath $dir)) { return $true }
  }
  return $false
}

function Test-SillyTavernRoot {
  param([string]$Dir)
  if ([string]::IsNullOrWhiteSpace($Dir)) { return $false }
  if ($Dir -notmatch '^[a-z]:[\\/]') {
    $Dir = (Get-Item -LiteralPath $Dir -Force -ErrorAction SilentlyContinue).FullName
    if (-not $Dir) { return $false }
  }
  $pkg = "$Dir\package.json"
  if ([System.IO.File]::Exists($pkg)) {
    try {
      $raw = [System.IO.File]::ReadAllText($pkg)
      if ($raw -match '^\s*\{' -and $raw -match 'sillytavern') {
        $name = ($raw | ConvertFrom-Json -ErrorAction Stop).name
        if ($name -is [string] -and $name -ieq 'sillytavern') { return $true }
      }
    } catch {}
  }
  return ([System.IO.File]::Exists("$Dir\server.js") -and
    [System.IO.Directory]::Exists("$Dir\public") -and
    ([System.IO.Directory]::Exists("$Dir\data") -or [System.IO.Directory]::Exists("$Dir\default")) -and
    ([System.IO.Directory]::Exists("$Dir\public\scripts") -or [System.IO.File]::Exists("$Dir\default\config.yaml") -or
     [System.IO.File]::Exists("$Dir\config.yaml") -or [System.IO.File]::Exists("$Dir\Start.bat") -or
     [System.IO.Directory]::Exists("$Dir\src\endpoints")))
}

# Resolve junctions in parent components too. PS 5.1 has no ResolveLinkTarget().
function Get-StDirectoryKey {
  param([string]$Dir, [int]$Depth = 0)
  if ($Depth -gt 16) { throw $script:M.ext_link_error }
  $item = Get-Item -LiteralPath $Dir -Force -ErrorAction Stop
  $suffix = ''
  while ($item) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
      $target = [string]($item.Target | Select-Object -First 1)
      if (-not $target) { throw $script:M.ext_link_error }
      if (-not [IO.Path]::IsPathRooted($target)) { $target = Join-Path $item.Parent.FullName $target }
      return Get-StDirectoryKey ($target + $suffix) ($Depth + 1)
    }
    if (-not $item.Parent) { return ($item.FullName.TrimEnd('\') + $suffix) }
    $suffix = '\' + $item.Name + $suffix
    $item = $item.Parent
  }
}

function Get-ManagedStKey {
  $managed = Join-Path (Get-ManagedPluginDataDir) 'sillytavern'
  if ([IO.Directory]::Exists($managed)) { return Get-StDirectoryKey $managed }
  return $managed
}

function Get-StCommandPaths {
  param([string]$CommandLine)
  # Only absolute drive paths, either quoted or a complete unquoted token.
  $pattern = '(?i)(?:^|[\s"=])(?:"(?<file>[a-z]:[\\/][^"]+)"|(?<file>[a-z]:[\\/][^\s"]+)(?=\s|"|$))'
  foreach ($match in [regex]::Matches($CommandLine, $pattern)) {
    $file = $match.Groups['file'].Value
    if ($file.IndexOfAny([IO.Path]::GetInvalidPathChars()) -lt 0) { $file }
  }
}

function Get-StProcessDirs {
  param($Processes = $null)
  if ($null -eq $Processes) {
    try {
      $Processes = Get-CimInstance -ClassName Win32_Process -Property Name,ProcessId,ParentProcessId,CommandLine -OperationTimeoutSec 1 -ErrorAction Stop
    } catch { return }
  }
  $byId = @{}
  foreach ($p in $Processes) { $byId[[string]$p.ProcessId] = $p }
  foreach ($p in $Processes) {
    if ($p.Name -ine 'node.exe') { continue }
    foreach ($file in (Get-StCommandPaths $p.CommandLine)) {
      if ($file -match '[\\/]server\.js$') { [IO.Path]::GetDirectoryName($file) }
    }
    $parent = $byId[[string]$p.ParentProcessId]
    if ($parent) {
      foreach ($file in (Get-StCommandPaths $parent.CommandLine)) {
        if ($file -match '\.(bat|cmd)$') { [IO.Path]::GetDirectoryName($file) }
      }
    }
  }
}

function Test-StLocalPath {
  param([string]$Path)
  if ($Path -notmatch '^[a-z]:[\\/]') { return $false }
  try { return ([IO.DriveInfo]::new($Path.Substring(0,1)).DriveType -eq 'Fixed') } catch { return $false }
}

function Get-StShortcutDirs {
  param($Shortcut)
  $paths = @($Shortcut.TargetPath, $Shortcut.WorkingDirectory) + @(Get-StCommandPaths $Shortcut.Arguments)
  foreach ($path in $paths) {
    if (-not (Test-StLocalPath $path)) { continue }
    if ([IO.Directory]::Exists($path)) { $path }
    elseif ($path -match '\.(exe|bat|cmd|js|ps1|vbs)$') { [IO.Path]::GetDirectoryName($path) }
  }
}

function Get-DesktopStDirs {
  param($Timer)
  $count = 0
  $shell = $null
  try {
    $shell = New-Object -ComObject WScript.Shell
    foreach ($desktop in @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('CommonDesktopDirectory'))) {
      if (-not (Test-StLocalPath $desktop) -or -not (Test-StScanParent $desktop)) { continue }
      try {
        foreach ($file in [IO.Directory]::EnumerateFiles($desktop, '*.lnk')) {
          if (++$count -gt 60 -or $Timer.ElapsedMilliseconds -ge 1500) { return }
          try { Get-StShortcutDirs ($shell.CreateShortcut($file)) } catch {}
        }
      } catch {}
    }
  } catch {
    # COM may be unavailable.
  } finally {
    if ($shell) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell) }
  }
}

function Test-StScanParent {
  param([string]$Dir)
  if ($Dir -match '^[a-z]:[\\/]$') { return $true }
  if ($Dir -match '(?:^|[\\/])(?:Windows|System32|Program Files(?: \(x86\))?|ProgramData|\$Recycle\.Bin|System Volume Information|node_modules|\.git|\.cache|\.local|AppData)(?:[\\/])?$') { return $false }
  try {
    $attributes = [IO.File]::GetAttributes($Dir)
    return -not ($attributes -band ([IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Hidden -bor [IO.FileAttributes]::System))
  } catch { return $false }
}

function Find-ExistingSillyTavernEntries {
  param([bool]$Interactive = $false, [string[]]$Roots = @())
  $timer = [System.Diagnostics.Stopwatch]::StartNew()
  $enhanced = $Interactive -and $env:AGY_TAVERN_ST_DISCOVERY -ne 'isolated'
  $managed = Get-ManagedStKey
  $checked = @{}
  $found = @{}
  $labels = @($script:M.st_current, $script:M.st_process, $script:M.st_history, $script:M.st_script, $script:M.st_shortcut, $script:M.st_scan)

  function Add-StCandidate([string]$Path, [int]$Rank) {
    if ($Path -notmatch '^[a-z]:[\\/]' -or $timer.ElapsedMilliseconds -ge 1500) { return }
    try {
      $full = [IO.Path]::GetFullPath($Path)
      if (-not $checked.ContainsKey($full)) {
        if ($checked.Count -ge 500) { return }
        $checked[$full] = $null
        if (-not (Test-SillyTavernRoot -Dir $full)) { return }
        $key = Get-StDirectoryKey $full
        if ($key -eq $managed) { return }
        $checked[$full] = $key
        if (-not $found.ContainsKey($key)) {
          $found[$key] = [pscustomobject]@{ Path=$full; Rank=$Rank; Sources=@() }
        }
      }
      $key = $checked[$full]
      if ($key) {
        $entry = $found[$key]
        if ($Rank -lt $entry.Rank) { $entry.Rank = $Rank; $entry.Path = $full }
        if ($entry.Sources -notcontains $labels[$Rank]) { $entry.Sources += $labels[$Rank] }
      }
    } catch { return }
  }

  function Search-StChildren([string]$Parent, [int]$Rank, [bool]$Wrappers = $false) {
    if ($Parent -notmatch '^[a-z]:[\\/]' -or $checked.Count -ge 500 -or $timer.ElapsedMilliseconds -ge 1500 -or -not (Test-StScanParent $Parent)) { return }
    $count = 0
    try {
      foreach ($child in [System.IO.Directory]::EnumerateDirectories($Parent)) {
        if (++$count -gt 80 -or $checked.Count -ge 500 -or $timer.ElapsedMilliseconds -ge 1500) { break }
        if (-not (Test-StScanParent $child)) { continue }
        Add-StCandidate $child $Rank
        if ($Wrappers -and [IO.Path]::GetFileName($child) -match 'silly|tavern|launcher') {
          Search-StChildren $child $Rank
        }
      }
    } catch {}
  }

  function Search-StAnchor([string]$Anchor, [int]$Rank) {
    if ($Anchor -notmatch '^[a-z]:[\\/]') { return }
    Add-StCandidate $Anchor $Rank
    if (-not (Test-StScanParent $Anchor)) { return }
    $ancestor = [IO.DirectoryInfo]::new($Anchor).Parent
    for ($i = 0; $ancestor -and $i -lt 4; $i++) {
      Add-StCandidate $ancestor.FullName $Rank
      $ancestor = $ancestor.Parent
    }
    Search-StChildren $Anchor $Rank
  }

  Search-StAnchor (Get-Location).Path 0
  $registry = Get-ExternalRegistryFile
  if ([IO.File]::Exists($registry)) {
    try {
      foreach ($line in [IO.File]::ReadLines($registry)) {
        if ($timer.ElapsedMilliseconds -ge 1500 -or $checked.Count -ge 500) { break }
        Add-StCandidate ($line.Trim()) 2
      }
    } catch {}
  }
  Search-StAnchor $PSScriptRoot 3
  foreach ($root in $Roots) { Search-StChildren $root 5 $true }
  Search-StChildren $env:USERPROFILE 5 $true
  if ($enhanced -and $timer.ElapsedMilliseconds -lt 1500) {
    # Finish base discovery before potentially slow CIM or COM calls.
    foreach ($dir in (Get-StProcessDirs)) { Add-StCandidate $dir 1 }
    if ($timer.ElapsedMilliseconds -lt 1500) {
      Get-DesktopStDirs $timer | ForEach-Object { Add-StCandidate $_ 4 }
    }
    foreach ($dir in @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('MyDocuments'), (Join-Path $env:USERPROFILE 'Downloads'))) {
      if (Test-StLocalPath $dir) { Search-StChildren $dir 5 $true }
    }
    $containers = 'AI','Tools','Tool','Apps','App','Games','Game','Software','Programs','Portable','Dev','Workspace','Downloads','tmp','SillyTavern-Launcher'
    foreach ($drive in [System.IO.DriveInfo]::GetDrives()) {
      if ($timer.ElapsedMilliseconds -ge 1500 -or $checked.Count -ge 500) { break }
      if ($drive.DriveType -ne 'Fixed' -or -not $drive.IsReady) { continue }
      $root = $drive.RootDirectory.FullName
      Search-StChildren $root 5 $true
      foreach ($name in $containers) { Search-StChildren ($root + $name) 5 $true }
    }
  }
  $found.Values | Sort-Object Rank, Path
}

function Find-ExistingSillyTavernDirs {
  foreach ($entry in (Find-ExistingSillyTavernEntries)) { $entry.Path }
}

function Normalize-UserPathInput {
  param([string]$Raw)
  if ($null -eq $Raw) { return '' }
  $trimmed = $Raw.Trim()
  if ($trimmed.Length -lt 2) { return $trimmed }
  if (($trimmed.StartsWith('"') -and $trimmed.EndsWith('"')) -or ($trimmed.StartsWith("'") -and $trimmed.EndsWith("'"))) {
    $trimmed = $trimmed.Substring(1, $trimmed.Length - 2).Trim()
  }
  return $trimmed
}

function Test-CanUseFolderPicker {
  param([bool]$NonInteractiveFlag = $false)
  return (-not $NonInteractiveFlag -and [Environment]::UserInteractive -and
    [Threading.Thread]::CurrentThread.GetApartmentState() -eq 'STA' -and
    -not [Console]::IsInputRedirected -and -not $env:SSH_CONNECTION -and
    -not (Get-Variable PSSenderInfo -ValueOnly -ErrorAction SilentlyContinue) -and $Host.Name -ne 'ServerRemoteHost')
}

function Show-StFolderPicker {
  $owner = $dialog = $null
  try {
    Add-Type -AssemblyName System.Windows.Forms
    $owner = New-Object System.Windows.Forms.Form
    $owner.TopMost = $true
    $owner.ShowInTaskbar = $false
    $owner.Opacity = 0
    $owner.Show()
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = $script:M.st_browse
    $dialog.ShowNewFolderButton = $false
    if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { return $dialog.SelectedPath }
    return ''
  } finally {
    if ($dialog) { $dialog.Dispose() }
    if ($owner) { $owner.Dispose() }
  }
}

function Get-TtLauncherProfilePath {
  return Join-Path $env:APPDATA 'agy-tavern-plugin\tt-launcher.json'
}

function Read-TtLauncherProfileState {
  $file = Get-TtLauncherProfilePath
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
    return @{ Exists = $false; Valid = $false; Profile = $null }
  }
  try {
    $obj = [IO.File]::ReadAllText($file, [Text.Encoding]::UTF8) | ConvertFrom-Json
    if ($null -eq $obj) {
      return @{ Exists = $true; Valid = $false; Profile = $null }
    }
    return @{ Exists = $true; Valid = $true; Profile = $obj }
  } catch {
    return @{ Exists = $true; Valid = $false; Profile = $null }
  }
}

function Read-TtLauncherProfile {
  $state = Read-TtLauncherProfileState
  if ($state.Valid) { return $state.Profile }
  return $null
}

function Test-ExistingTtInstall {
  $state = Read-TtLauncherProfileState
  if (-not $state.Valid -or $null -eq $state.Profile) { return $false }
  $hasExt = [bool]($state.Profile.PSObject.Properties['ttExtDir'] -and [string]$state.Profile.ttExtDir)
  $hasExe = [bool]($state.Profile.PSObject.Properties['ttExe'] -and [string]$state.Profile.ttExe)
  return ($hasExt -or $hasExe)
}

function Test-ValidTtExtensionDirPath {
  param([string]$Dir)
  if ([string]::IsNullOrWhiteSpace($Dir)) { return $false }
  try {
    $norm = [IO.Path]::GetFullPath($Dir).TrimEnd('\', '/')
    if (-not $norm) { return $false }
    return ([IO.Path]::GetFileName($norm) -ieq 'agy-tavern-bridge-tt')
  } catch {
    return $false
  }
}

function Save-TtLauncherProfile {
  param(
    [string]$TtExe,
    [string]$TtExtDir,
    [string]$RepoDir,
    [string]$BindHost = '',
    [int]$NodePort = 0,
    [string]$NodeDataDir = '',
    [string]$Endpoint = '',
    [string]$NetMode = '',
    [string]$FirewallRule = '',
    [string]$ClientMode = 'full'
  )
  $file = Get-TtLauncherProfilePath
  Assert-RegularPath $file -File
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))
  $prevState = Read-TtLauncherProfileState
  $prevProf = if ($prevState.Valid) { $prevState.Profile } else { $null }
  $mergeOld = ($ClientMode -eq 'remote-only' -or $NodePort -le 0) -and ($null -ne $prevProf)
  $effExe = if ($TtExe) { $TtExe } elseif ($prevProf -and $prevProf.PSObject.Properties['ttExe']) { [string]$prevProf.ttExe } else { '' }
  $effBind = if ($BindHost) { $BindHost } elseif ($mergeOld -and $prevProf.PSObject.Properties['bindHost']) { [string]$prevProf.bindHost } else { '' }
  $effPort = if ($NodePort -gt 0) { $NodePort } elseif ($mergeOld -and $prevProf.PSObject.Properties['nodePort']) { [int]$prevProf.nodePort } else { 0 }
  $effData = if ($NodeDataDir) { $NodeDataDir } elseif ($mergeOld -and $prevProf.PSObject.Properties['nodeDataDir']) { [string]$prevProf.nodeDataDir } else { '' }
  $effEndp = if ($Endpoint) { $Endpoint } elseif ($mergeOld -and $prevProf.PSObject.Properties['endpoint']) { [string]$prevProf.endpoint } else { '' }
  $effNet = if ($NetMode) { $NetMode } elseif ($mergeOld -and $prevProf.PSObject.Properties['netMode'] -and [string]$prevProf.netMode) { [string]$prevProf.netMode } else { 'local' }
  $effFw = if ($FirewallRule) { $FirewallRule } elseif ($mergeOld -and $prevProf.PSObject.Properties['firewallRule']) { [string]$prevProf.firewallRule } else { '' }

  $protectedSet = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
  $protectedList = New-Object 'System.Collections.Generic.List[string]'
  $candidateDraft = [pscustomobject]@{ ttExe = $effExe; ttExtDir = $TtExtDir }
  foreach ($p in (@(Get-PreservedTtPaths $prevProf) + @(Get-PreservedTtPaths $candidateDraft))) {
    if (-not $p) { continue }
    $normP = [IO.Path]::GetFullPath($p)
    if ($protectedSet.Add($normP)) { $protectedList.Add($normP) }
  }

  $payloadObj = [ordered]@{
    clientMode = $ClientMode
    ttExe = $effExe
    ttExtDir = $TtExtDir
    repoDir = $RepoDir
    bindHost = $effBind
    nodePort = $effPort
    nodeDataDir = $effData
    endpoint = $effEndp
    netMode = $effNet
  }
  if ($effFw) {
    $payloadObj['firewallRule'] = $effFw
  }
  if ($protectedList.Count -gt 0) {
    $payloadObj['protectedTtPaths'] = @($protectedList)
  }
  Write-TtProfileData $payloadObj

  # Immediately mark repo dir if a portable TT lives inside it so later external TT attaches cannot lose protection.
  if ($RepoDir -and [IO.Directory]::Exists($RepoDir) -and (Test-ContainsPreservedData $RepoDir @($protectedList))) {
    $preserveMarker = Join-Path $RepoDir '.agy-preserve-tt'
    if (-not (Test-Path -LiteralPath $preserveMarker) -or -not ((Get-Item -LiteralPath $preserveMarker -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      [IO.File]::WriteAllText($preserveMarker, 'preserve-portable-tt', (New-Object Text.UTF8Encoding($false)))
    }
  }
}

function Write-TtProfileData {
  param($Data)
  $file = Get-TtLauncherProfilePath
  Assert-RegularPath $file -File
  $json = $Data | ConvertTo-Json -Depth 4
  Write-AtomicTtFile ([IO.Path]::GetDirectoryName($file)) ([IO.Path]::GetFileName($file)) ([Text.Encoding]::UTF8.GetBytes($json))
}

function Get-TtDefaultExtensionDir {
  param(
    [string]$ExplicitDataDir = '',
    [string]$TtExe = ''
  )
  $raw = Normalize-UserPathInput -Raw $ExplicitDataDir
  if ($raw) {
    $norm = [IO.Path]::GetFullPath($raw).TrimEnd('\')
    if ([IO.Path]::GetFileName($norm) -ieq 'agy-tavern-bridge-tt') { return $norm }
    if ([IO.Path]::GetFileName($norm) -ieq 'extensions') { return Join-Path $norm 'agy-tavern-bridge-tt' }
    if (Test-Path -LiteralPath (Join-Path $norm 'default-user\extensions') -PathType Container) {
      return Join-Path $norm 'default-user\extensions\agy-tavern-bridge-tt'
    }
    return Join-Path $norm 'data\default-user\extensions\agy-tavern-bridge-tt'
  }
  $exeClean = Normalize-UserPathInput -Raw $TtExe
  if ($exeClean) {
    $exeDir = Split-Path -Parent $exeClean
    $exeName = Split-Path -Leaf $exeClean
    if ($exeDir -and (
      (Test-Path -LiteralPath (Join-Path $exeDir 'data\default-user') -PathType Container) -or
      (Test-Path -LiteralPath (Join-Path $exeDir 'data\_tauritavern') -PathType Container) -or
      ($exeName -match '(?i)portable')
    )) {
      return Join-Path $exeDir 'data\default-user\extensions\agy-tavern-bridge-tt'
    }
  }
  return Join-Path $env:APPDATA 'com.tauritavern.client\data\default-user\extensions\agy-tavern-bridge-tt'
}

function Resolve-TtExeFromPath {
  param([string]$RawPath)
  $clean = Normalize-UserPathInput -Raw $RawPath
  if (-not $clean) { return '' }
  $item = Get-Item -LiteralPath $clean -Force -ErrorAction SilentlyContinue
  if ($item -is [IO.FileInfo] -and $item.Extension -ieq '.exe') {
    return $item.FullName
  }
  if ($item -is [IO.DirectoryInfo]) {
    foreach ($candidate in @('tauritavern.exe', 'TauriTavern.exe')) {
      $full = Join-Path $item.FullName $candidate
      if (Test-Path -LiteralPath $full -PathType Leaf) {
        return (Get-Item -LiteralPath $full -Force).FullName
      }
    }
    $found = Get-ChildItem -LiteralPath $item.FullName -Filter '*tauri*tavern*.exe' -File -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -notmatch '(?i)(setup|install|uninst|update)' } |
      Select-Object -First 1
    if ($found) { return $found.FullName }
  }
  return ''
}

function Show-TtExePicker {
  $owner = $dialog = $null
  try {
    Add-Type -AssemblyName System.Windows.Forms
    $owner = New-Object System.Windows.Forms.Form
    $owner.TopMost = $true
    $owner.ShowInTaskbar = $false
    $owner.Opacity = 0
    $owner.Show()
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = $script:M.tt_browse_title
    $dialog.Filter = 'TauriTavern (tauritavern.exe)|tauritavern.exe|Executable (*.exe)|*.exe'
    $dialog.CheckFileExists = $true
    $dialog.Multiselect = $false
    if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { return $dialog.FileName }
    return ''
  } finally {
    if ($dialog) { $dialog.Dispose() }
    if ($owner) { $owner.Dispose() }
  }
}

function Get-TtUninstallRegistryPaths {
  $paths = New-Object System.Collections.Generic.List[string]
  $roots = @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
  )
  foreach ($root in $roots) {
    try {
      foreach ($item in (Get-ItemProperty -Path $root -ErrorAction SilentlyContinue)) {
        $name = [string]$item.DisplayName
        $keyName = [string]$item.PSChildName
        if ($name -notmatch '(?i)tauri.*tavern' -and $keyName -notmatch '(?i)tauri.*tavern') { continue }
        if ($item.InstallLocation) {
          $loc = Normalize-UserPathInput -Raw ([string]$item.InstallLocation)
          if ($loc) { $paths.Add($loc) }
        }
        if ($item.DisplayIcon) {
          $icon = [string]$item.DisplayIcon
          $icon = [regex]::Replace($icon, ',\s*-?\d+\s*$', '')
          $icon = Normalize-UserPathInput -Raw $icon
          if ($icon) { $paths.Add($icon) }
        }
      }
    } catch {}
  }
  return @($paths)
}

function Find-ExistingTauriTavernEntries {
  param([bool]$Interactive = $false, [string[]]$Roots = @())
  $timer = [System.Diagnostics.Stopwatch]::StartNew()
  $isolated = $env:AGY_TAVERN_ST_DISCOVERY -eq 'isolated'
  $enhanced = $Interactive -and -not $isolated
  $checked = @{}
  $byKey = @{}
  $order = New-Object System.Collections.Generic.List[string]
  $labels = @($script:M.st_current, $script:M.st_process, $script:M.st_history, $script:M.st_script, $script:M.st_shortcut, $script:M.st_scan)

  function Add-TtCandidate([string]$ExePath, [int]$Rank) {
    $resolved = Resolve-TtExeFromPath -RawPath $ExePath
    if (-not $resolved) { return }
    $key = $resolved.ToLowerInvariant()
    $label = $labels[$Rank]
    if ($byKey.ContainsKey($key)) {
      $entry = $byKey[$key]
      if ($Rank -lt $entry.Rank) { $entry.Rank = $Rank; $entry.Path = $resolved }
      if ($entry.Sources -notcontains $label) { $entry.Sources += $label }
      return
    }
    $byKey[$key] = [pscustomobject]@{ Path = $resolved; Rank = $Rank; Sources = @($label) }
    $order.Add($key)
  }

  function Add-TtDirCandidate([string]$Dir, [int]$Rank) {
    if ($Dir -notmatch '^[a-z]:[\\/]' -or $timer.ElapsedMilliseconds -ge 1500) { return }
    try {
      $full = [IO.Path]::GetFullPath($Dir)
      $dirKey = $full.ToLowerInvariant()
      if (-not $checked.ContainsKey($dirKey)) {
        if ($checked.Count -ge 500) { return }
        $checked[$dirKey] = ''
        if (-not [IO.Directory]::Exists($full)) { return }
        $hit = ''
        $direct = Join-Path $full 'tauritavern.exe'
        if ([IO.File]::Exists($direct)) {
          $hit = (Get-Item -LiteralPath $direct -Force -ErrorAction SilentlyContinue).FullName
        } else {
          foreach ($f in [IO.Directory]::EnumerateFiles($full, '*tauri*tavern*.exe')) {
            if ([IO.Path]::GetFileName($f) -notmatch '(?i)(setup|install|uninst|update)') {
              $hit = $f
              break
            }
          }
        }
        $checked[$dirKey] = $hit
      }
      if ($checked[$dirKey]) {
        Add-TtCandidate $checked[$dirKey] $Rank
      }
    } catch {}
  }

  function Search-TtChildren([string]$Parent, [int]$Rank, [bool]$Wrappers = $false) {
    if ($Parent -notmatch '^[a-z]:[\\/]' -or $checked.Count -ge 500 -or $timer.ElapsedMilliseconds -ge 1500 -or -not (Test-StScanParent $Parent)) { return }
    Add-TtDirCandidate $Parent $Rank
    $count = 0
    try {
      foreach ($child in [System.IO.Directory]::EnumerateDirectories($Parent)) {
        if (++$count -gt 80 -or $checked.Count -ge 500 -or $timer.ElapsedMilliseconds -ge 1500) { break }
        if (-not (Test-StScanParent $child)) { continue }
        Add-TtDirCandidate $child $Rank
        if ($Wrappers -and [IO.Path]::GetFileName($child) -match 'tauri|tavern|silly|launcher') {
          Search-TtChildren $child $Rank
        }
      }
    } catch {}
  }

  function Search-TtAnchor([string]$Anchor, [int]$Rank) {
    if ($Anchor -notmatch '^[a-z]:[\\/]') { return }
    Add-TtDirCandidate $Anchor $Rank
    if (-not (Test-StScanParent $Anchor)) { return }
    $ancestor = [IO.DirectoryInfo]::new($Anchor).Parent
    for ($i = 0; $ancestor -and $i -lt 4; $i++) {
      Add-TtDirCandidate $ancestor.FullName $Rank
      $ancestor = $ancestor.Parent
    }
    Search-TtChildren $Anchor $Rank
  }

  Search-TtAnchor (Get-Location).Path 0
  $saved = Read-TtLauncherProfile
  if ($saved -and $saved.ttExe) {
    Add-TtCandidate ([string]$saved.ttExe) 2
  }
  Search-TtAnchor $PSScriptRoot 3
  foreach ($root in $Roots) { Search-TtChildren $root 5 $true }
  Search-TtChildren $env:USERPROFILE 5 $true

  if (-not $isolated) {
    try {
      foreach ($proc in (Get-CimInstance -ClassName Win32_Process -Property Name,ExecutablePath -OperationTimeoutSec 1 -ErrorAction SilentlyContinue)) {
        if ($proc.Name -match '(?i)tauri.*tavern.*\.exe$' -and $proc.ExecutablePath) {
          Add-TtCandidate ([string]$proc.ExecutablePath) 1
        }
      }
    } catch {}

    foreach ($regPath in (Get-TtUninstallRegistryPaths)) {
      Add-TtCandidate $regPath 5
    }

    $commonDirs = @(
      (Join-Path $env:LOCALAPPDATA 'TauriTavern'),
      (Join-Path $env:LOCALAPPDATA 'Programs\TauriTavern'),
      (Join-Path $env:ProgramFiles 'TauriTavern'),
      (Join-Path $env:USERPROFILE 'TauriTavern')
    )
    if (${env:ProgramFiles(x86)}) {
      $commonDirs += (Join-Path ${env:ProgramFiles(x86)} 'TauriTavern')
    }
    foreach ($dir in $commonDirs) {
      if ($dir -and [IO.Directory]::Exists($dir)) {
        Add-TtCandidate $dir 5
      }
    }
  }

  if ($enhanced -and $timer.ElapsedMilliseconds -lt 1500) {
    Get-DesktopStDirs $timer | ForEach-Object { Add-TtCandidate $_ 4 }
    foreach ($dir in @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('MyDocuments'), (Join-Path $env:USERPROFILE 'Downloads'))) {
      if (Test-StLocalPath $dir) { Search-TtChildren $dir 5 $true }
    }
    $containers = 'AI','Tools','Tool','Apps','App','Games','Game','Software','Programs','Portable','Dev','Workspace','Downloads','tmp','TauriTavern','SillyTavern-Launcher'
    foreach ($drive in [System.IO.DriveInfo]::GetDrives()) {
      if ($timer.ElapsedMilliseconds -ge 1500 -or $checked.Count -ge 500) { break }
      if ($drive.DriveType -ne 'Fixed' -or -not $drive.IsReady) { continue }
      $root = $drive.RootDirectory.FullName
      Search-TtChildren $root 5 $true
      foreach ($name in $containers) { Search-TtChildren ($root + $name) 5 $true }
    }
  }

  $entries = foreach ($key in $order) { $byKey[$key] }
  return @($entries | Sort-Object Rank, Path)
}

function Resolve-TauriTavernExe {
  param(
    [string]$ExplicitExe = '',
    [bool]$NonInteractiveFlag = $false
  )
  $chosen = Resolve-TtExeFromPath -RawPath $ExplicitExe
  if ($ExplicitExe -and -not $chosen) {
    throw (Format-Msg $script:M.tt_exe_missing @($ExplicitExe))
  }
  if (-not $chosen) {
    Write-Step $script:M.tt_scanning
    $interactive = -not $NonInteractiveFlag -and -not [Console]::IsInputRedirected
    $detected = @(Find-ExistingTauriTavernEntries -Interactive $interactive)
    if ($NonInteractiveFlag) {
      if ($detected.Count -ne 1) { throw $script:M.tt_non_interactive_need }
      $chosen = $detected[0].Path
      Write-Ok (Format-Msg $script:M.tt_auto_picked @($chosen))
    } else {
      $gui = Test-CanUseFolderPicker -NonInteractiveFlag $NonInteractiveFlag
      if ($detected.Count) {
        Write-SafeHost -Text $script:M.tt_found_title -Color 'Cyan'
        for ($idx = 0; $idx -lt $detected.Count; $idx++) {
          Write-Host ("  {0}) {1} [{2}]" -f ($idx + 1), $detected[$idx].Path, ($detected[$idx].Sources -join ' / '))
        }
        Write-Host $script:M.tt_found_manual
      } else {
        Write-WarnLine $script:M.tt_not_found_auto
      }
      while ($true) {
        if ($detected.Count) {
          if ($gui) { Write-Host $script:M.tt_browse_option }
          $pick = (Read-Host $script:M.tt_choose_prompt).Trim()
          if (-not $pick) { $pick = '1' }
        } elseif ($gui) {
          $pick = (Read-Host $script:M.tt_browse_prompt).Trim()
          if (-not $pick) { $pick = 'B' }
        } else { $pick = '0' }
        if ($gui -and $pick -ieq 'B') {
          try { $raw = Show-TtExePicker } catch {
            $gui = $false
            Write-WarnLine $script:M.st_browse_error
            $raw = ''
          }
          if (-not $raw) { continue }
          $chosen = Resolve-TtExeFromPath -RawPath $raw
          if (-not $chosen) {
            Write-WarnLine (Format-Msg $script:M.tt_exe_missing @($raw))
            continue
          }
          $pickedName = [IO.Path]::GetFileName($chosen)
          if ($pickedName -notmatch '(?i)tauri.*tavern.*\.exe$') {
            $cfm = (Read-Host (Format-Msg $script:M.tt_exe_confirm_other @($pickedName))).Trim()
            if ($cfm -notmatch '^(?i)y(es)?$') { $chosen = ''; continue }
          }
        } elseif ($pick -eq '0') {
          $raw = Read-Host $script:M.tt_input_prompt
          $chosen = Resolve-TtExeFromPath -RawPath $raw
          if (-not $chosen) {
            Write-WarnLine (Format-Msg $script:M.tt_exe_missing @($raw))
            continue
          }
          $pickedName = [IO.Path]::GetFileName($chosen)
          if ($pickedName -notmatch '(?i)tauri.*tavern.*\.exe$') {
            $cfm = (Read-Host (Format-Msg $script:M.tt_exe_confirm_other @($pickedName))).Trim()
            if ($cfm -notmatch '^(?i)y(es)?$') { $chosen = ''; continue }
          }
        } elseif ($pick -match '^\d+$' -and [int]$pick -ge 1 -and [int]$pick -le $detected.Count) {
          $chosen = $detected[[int]$pick - 1].Path
        } else {
          throw (Format-Msg $script:M.tt_choose_invalid @($pick))
        }
        break
      }
    }
  }
  if (-not $chosen) {
    throw (Format-Msg $script:M.tt_exe_missing @($ExplicitExe))
  }
  return $chosen
}

function Find-DefaultFreeNodePort {
  param([int]$StartPort = 18767)
  for ($p = $StartPort; $p -le [Math]::Min($StartPort + 100, 65535); $p++) {
    if (-not (Test-PortInUse -Port $p)) { return $p }
    $info = Get-PortListenerInfo -Port $p
    if ($info.OwnNodeOnly) { return $p }
  }
  return Get-RandomHighPort
}

function Resolve-TtNodePort {
  param(
    [int]$PresetPort = 0,
    [bool]$NonInteractiveFlag = $false
  )
  if ($PresetPort -gt 0) {
    if ($PresetPort -lt 1024 -or $PresetPort -gt 65535) {
      throw (Format-Msg $script:M.tt_port_err @($PresetPort))
    }
    if (Test-PortInUse -Port $PresetPort) {
      $info = Get-PortListenerInfo -Port $PresetPort
      if (-not $info.OwnNodeOnly) {
        if ($info.OwnerName) { throw (Format-Msg $script:M.node_port_conflict_owner @($PresetPort, $info.OwnerName)) }
        throw (Format-Msg $script:M.port_conflict @($PresetPort))
      }
    }
    return $PresetPort
  }
  $defaultPort = Find-DefaultFreeNodePort -StartPort 18767
  if ($NonInteractiveFlag) {
    return $defaultPort
  }
  if ($defaultPort -ne 18767) {
    Write-WarnLine (Format-Msg $script:M.tt_port_shifted @($defaultPort))
  }
  while ($true) {
    $value = (Read-Host (Format-Msg $script:M.tt_port_prompt @($defaultPort))).Trim()
    if (-not $value) { return $defaultPort }
    $number = 0
    if ($value -notmatch '^\d+$' -or -not [int]::TryParse($value, [ref]$number) -or $number -lt 1024 -or $number -gt 65535) {
      Write-WarnLine (Format-Msg $script:M.tt_port_err @($value))
    } elseif (Test-PortInUse -Port $number) {
      $listenerInfo = Get-PortListenerInfo -Port $number
      if ($listenerInfo.OwnNodeOnly) {
        Write-Step (Format-Msg $script:M.node_port_self @($number))
        return $number
      } elseif ($listenerInfo.OwnerName) {
        Write-WarnLine (Format-Msg $script:M.node_port_conflict_owner @($number, $listenerInfo.OwnerName))
      } else {
        Write-WarnLine (Format-Msg $script:M.port_conflict @($number))
      }
    } else {
      return $number
    }
  }
}

function Resolve-TtNetworkAccess {
  param(
    [int]$NodePort,
    [string]$NetMode = 'auto',
    [string]$PublicIp = '',
    [string]$PublicEndpoint = '',
    [bool]$NonInteractiveFlag = $false
  )
  $chosen = if ($NetMode) { $NetMode.Trim().ToLowerInvariant() } else { 'auto' }
  if ($chosen -notin @('auto', 'local', 'lan')) {
    throw (Format-Msg $script:M.tt_net_unsupported @($chosen))
  }
  if ($chosen -eq 'auto') {
    if ($NonInteractiveFlag -or [Console]::IsInputRedirected) {
      $chosen = 'local'
    } else {
      Write-Host ''
      Write-SafeHost -Text $script:M.tt_net_title -Color 'Cyan'
      Write-Host $script:M.tt_net_opt1
      Write-Host $script:M.tt_net_opt2
      $pick = (Read-Host $script:M.tt_net_prompt).Trim()
      if (-not $pick) { $pick = '1' }
      switch ($pick) {
        '1' { $chosen = 'local' }
        '2' { $chosen = 'lan' }
        default { throw (Format-Msg $script:M.tt_net_invalid @($pick)) }
      }
    }
  }
  if ($chosen -eq 'local') {
    $ep = if ($PublicEndpoint) { $PublicEndpoint } else { "http://127.0.0.1:${NodePort}" }
    return @{
      NetMode = 'local'
      BindHost = '127.0.0.1'
      Endpoint = $ep
      CertPath = ''
      KeyPath = ''
    }
  }
  return Resolve-NodeNetworkTopology -NodePort $NodePort -NetMode $chosen -PublicIp $PublicIp -PublicEndpoint $PublicEndpoint -NonInteractiveFlag $NonInteractiveFlag
}

function Assert-RegularPath {
  param([string]$Path, [switch]$File)
  $parent = [IO.Path]::GetDirectoryName($Path)
  if ($parent) { Assert-RegularPath -Path $parent }
  try {
    $attrs = [IO.File]::GetAttributes($Path)
  } catch [IO.FileNotFoundException] {
    return
  } catch [IO.DirectoryNotFoundException] {
    return
  }
  if (($attrs -band [IO.FileAttributes]::ReparsePoint) -or
      ([bool]($attrs -band [IO.FileAttributes]::Directory) -eq [bool]$File)) {
    throw "Unsafe path (reparse point or wrong file type): $Path"
  }
}

function Get-SafeTtAssetPath {
  param([string]$Root, [string]$Name)
  $path = [IO.Path]::GetFullPath([IO.Path]::Combine($Root, $Name))
  if ([IO.Path]::GetDirectoryName($path) -ne $Root) { throw "Invalid TT asset path: $path" }
  Assert-RegularPath -Path $path -File
  return $path
}

function Write-AtomicTtFile {
  param([string]$Root, [string]$Name, [byte[]]$Content)
  $temp = Get-SafeTtAssetPath $Root ([IO.Path]::GetRandomFileName())
  $stream = [IO.File]::Open($temp, 'CreateNew', 'Write', 'None')
  try {
    try { $stream.Write($Content, 0, $Content.Length) } finally { $stream.Dispose() }
    Assert-RegularPath $temp -File
    $dest = Get-SafeTtAssetPath $Root $Name
    if ([IO.File]::Exists($dest)) {
      [IO.File]::Replace($temp, $dest, [System.Management.Automation.Language.NullString]::Value)
    } else {
      [IO.File]::Move($temp, $dest)
    }
  } finally {
    if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
  }
}

function Install-TtExtensionAssets {
  param(
    [string]$RepoDir,
    [string]$TargetExtDir
  )
  if (-not (Test-ValidTtExtensionDirPath -Dir $TargetExtDir)) {
    throw (Format-Msg $script:M.tt_ext_uninst_skip @($TargetExtDir))
  }
  $distDir = Join-Path $RepoDir 'dist\tt-ui-extension'
  $files = @('manifest.json', 'index.js', 'style.css')
  foreach ($f in $files) {
    $src = Join-Path $distDir $f
    if (-not (Test-Path -LiteralPath $src -PathType Leaf) -or (Get-Item -LiteralPath $src).Length -le 0) {
      throw (Format-Msg $script:M.tt_ext_missing_dist @($f))
    }
  }
  Write-Step (Format-Msg $script:M.tt_ext_installing @($TargetExtDir))
  $root = [IO.Path]::GetFullPath($TargetExtDir).TrimEnd('\', '/')
  Assert-RegularPath -Path $root
  foreach ($name in ($files + '.agy-installer-managed')) {
    [void](Get-SafeTtAssetPath $root $name)
  }
  [void][IO.Directory]::CreateDirectory($root)
  foreach ($f in $files) {
    Write-AtomicTtFile $root $f ([IO.File]::ReadAllBytes((Join-Path $distDir $f)))
  }
  $markerJson = ([ordered]@{
    managedBy = 'antigravity-tavern-plugin'
    extension = 'agy-tavern-bridge-tt'
    files = @('manifest.json', 'index.js', 'style.css', '.agy-installer-managed')
  } | ConvertTo-Json -Depth 3)
  Write-AtomicTtFile $root '.agy-installer-managed' ([Text.Encoding]::UTF8.GetBytes($markerJson))
  Write-Ok (Format-Msg $script:M.tt_ext_installed @($TargetExtDir))
}

function Remove-TtExtensionIfManaged {
  param([string]$TargetDir)
  if ([string]::IsNullOrWhiteSpace($TargetDir)) { return $false }
  if (-not (Test-ValidTtExtensionDirPath -Dir $TargetDir)) {
    Write-WarnLine (Format-Msg $script:M.tt_ext_uninst_skip @($TargetDir))
    return $false
  }
  $norm = [IO.Path]::GetFullPath($TargetDir).TrimEnd('\', '/')
  try {
    foreach ($name in @('manifest.json', 'index.js', 'style.css', '.agy-installer-managed')) {
      [void](Get-SafeTtAssetPath $norm $name)
    }
  } catch {
    Write-WarnLine $_.Exception.Message
    return $false
  }
  if (-not (Test-Path -LiteralPath $norm -PathType Container)) { return $false }
  if (Test-ContainsPreservedData $norm $preservedPaths) {
    Write-WarnLine "Keeping directory containing user data: $norm"
    return $false
  }
  $manifestPath = Join-Path $norm 'manifest.json'
  $markerPath = Join-Path $norm '.agy-installer-managed'
  $manifestValid = $false
  if (Test-Path -LiteralPath $manifestPath -PathType Leaf) {
    try {
      $mObj = [IO.File]::ReadAllText($manifestPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
      if ($null -ne $mObj -and ($mObj.PSObject.Properties['version'] -or $mObj.PSObject.Properties['display_name'] -or $mObj.PSObject.Properties['name'])) {
        $manifestValid = $true
      }
    } catch {
      $manifestValid = $false
    }
  }
  $markerValid = $false
  if (Test-Path -LiteralPath $markerPath -PathType Leaf) {
    try {
      $mkObj = [IO.File]::ReadAllText($markerPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
      if ($null -ne $mkObj -and $mkObj.managedBy -eq 'antigravity-tavern-plugin') {
        $markerValid = $true
      }
    } catch {
      $markerValid = $false
    }
  }
  if (-not $manifestValid -or -not $markerValid) {
    Write-WarnLine (Format-Msg $script:M.tt_ext_uninst_skip @($norm))
    return $false
  }
  $removedFile = $false
  foreach ($f in @('manifest.json', 'index.js', 'style.css', '.agy-installer-managed')) {
    $fp = Join-Path $norm $f
    if (Test-Path -LiteralPath $fp -PathType Leaf) {
      Remove-Item -LiteralPath $fp -Force
      $removedFile = $true
    }
  }
  $remaining = @(Get-ChildItem -LiteralPath $norm -Force -ErrorAction SilentlyContinue)
  if ($remaining.Count -eq 0) {
    Remove-Item -LiteralPath $norm -Force
    Write-Ok (Format-Msg $script:M.uninst_removed @($norm))
    return $true
  }
  if ($removedFile) {
    Write-WarnLine (Format-Msg $script:M.tt_ext_nonempty_keep @($norm))
  }
  return $removedFile
}

function Test-ManagedLauncher {
  param([string]$Path, [switch]$AllowMissing)
  try {
    Assert-RegularPath -Path ([IO.Path]::GetFullPath($Path)) -File
    if (-not [IO.File]::Exists($Path)) { return [bool]$AllowMissing }
    $text = [IO.File]::ReadAllText($Path)
    if ($text -cmatch '(?m)^:: AGY-TAVERN-MANAGED-LAUNCHER\r?$') { return $true }
    if ($Path -like '*.vbs') {
      return ($text -match '\.Run\b.*dist\\remote-node\\index\.mjs.*--host .*--port ')
    }
    $lines = @($text -split '\r?\n' | Where-Object { $_.Trim() -ne '' })
    if ($lines.Count -lt 4 -or $lines.Count -gt 24) { return $false }
    if ($lines[0] -ne '@echo off') { return $false }
    if ($text -notmatch '(?m)^cd /d "') { return $false }
    $allowedLegacy = @(
      '^@echo off$',
      '^chcp 65001 >nul$',
      '^setlocal(\s+DisableDelayedExpansion)?$',
      '^endlocal$',
      '^cd /d "[^"]+"(\s*\|\|\s*exit /b 1)?$',
      '^set "PATH=[^"]+"$',
      '^echo(\.|\s+.*)$',
      '^pause$',
      '^if errorlevel 1(\s+pause|\s*\()$',
      '^\)$',
      '^start "Antigravity Remote Node" /min .*dist\\remote-node\\index\.mjs.*--host .*--port \d+',
      '^node dist\\launcher\\index\.mjs --headless-acp\b',
      '^node server\.js .*--dataRoot ".*\\tavern-data" --port \d+',
      '^node\.exe "\.\\scripts\\launch-tt\.mjs" --detach$',
      '^powershell\.exe -NoProfile .*?-File "\.\\scripts\\setup-windows\.ps1" -(Pair|NodeStop) -InstallDir "%CD%"',
      '^".*\\node\.exe" ".*\\dist\\remote-node\\index\.mjs" --host .* --port \d+'
    )
    foreach ($ln in $lines) {
      $trimLn = $ln.Trim()
      $matched = $false
      foreach ($pat in $allowedLegacy) {
        if ($trimLn -match $pat) { $matched = $true; break }
      }
      if (-not $matched) { return $false }
    }
    return ($text -match '(?m)^start "Antigravity Remote Node" /min .*dist\\remote-node\\index\.mjs.*--host .*--port ' -or
            $text -match '(?m)^node dist\\launcher\\index\.mjs --headless-acp\b' -or
            $text -match '(?m)^node server\.js .*--dataRoot ".*\\tavern-data" --port \d+' -or
            $text -match '(?m)^node\.exe "\.\\scripts\\launch-tt\.mjs" --detach\r?$' -or
            $text -match '(?m)^powershell\.exe -NoProfile .*?-File "\.\\scripts\\setup-windows\.ps1" -(Pair|NodeStop) -InstallDir "%CD%"' -or
            $text -match '(?m)^".*\\node\.exe" ".*\\dist\\remote-node\\index\.mjs" --host .* --port \d+')
  } catch { return $false }
}

function Remove-ManagedLauncher {
  param([string]$TargetPath)
  if (-not (Test-ManagedLauncher $TargetPath)) { return $false }
  [IO.File]::Delete($TargetPath)
  Write-Ok (Format-Msg $script:M.uninst_removed @($TargetPath))
  return $true
}

function Write-ManagedLauncher {
  param([string]$Path, [string[]]$Lines)
  if (-not (Test-ManagedLauncher $Path -AllowMissing)) {
    Write-WarnLine (Format-Msg $script:M.launcher_keep @($Path))
    return $false
  }
  $marked = @($Lines[0], ':: AGY-TAVERN-MANAGED-LAUNCHER') + $Lines[1..($Lines.Length - 1)]
  [IO.File]::WriteAllLines($Path, $marked, (New-Object Text.UTF8Encoding($false)))
  return $true
}

function Write-TtCompanionLauncher {
  param(
    [string]$RepoDir,
    [string]$TargetDir = '',
    [string]$NodeDataDir = ''
  )
  $common = @(
    '@echo off'
    'chcp 65001 >nul'
    'setlocal DisableDelayedExpansion'
    ('cd /d "{0}" || exit /b 1' -f $RepoDir.Replace('%', '%%'))
    'set "PATH=%LOCALAPPDATA%\agy\bin;%ProgramFiles%\nodejs;%ProgramFiles%\Git\cmd;%PATH%"'
  )
  $launchLines = $common + @(
    'node.exe ".\scripts\launch-tt.mjs" --detach'
    'if errorlevel 1 pause'
  )
  $pairDataArg = ''
  if ($NodeDataDir) {
    $pairDataArg = (' -NodeDataDir "{0}"' -f $NodeDataDir.Replace('%', '%%'))
  }
  $pairBatLines = $common + @(
    ('powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\setup-windows.ps1" -Pair -InstallDir "%CD%"' + $pairDataArg)
    'if errorlevel 1 pause'
  )
  $repoNorm = if ($RepoDir) { [IO.Path]::GetFullPath($RepoDir).TrimEnd('\').ToLowerInvariant() } else { '' }
  if ($RepoDir -and (Test-Path -LiteralPath $RepoDir -PathType Container)) {
    $launchPath = Join-Path $RepoDir $script:M.tt_bat_name
    if (Write-ManagedLauncher $launchPath $launchLines) {
      Write-Ok (Format-Msg $script:M.tt_launcher_ok @($launchPath))
    }
    $pairPath = Join-Path $RepoDir $script:M.tt_pair_bat_name
    if (Write-ManagedLauncher $pairPath $pairBatLines) {
      Write-Ok (Format-Msg $script:M.tt_pair_bat_ok @($pairPath))
    }
  }
  if ($TargetDir -and (Test-Path -LiteralPath $TargetDir -PathType Container)) {
    $targetNorm = [IO.Path]::GetFullPath($TargetDir).TrimEnd('\').ToLowerInvariant()
    if ($targetNorm -ne $repoNorm) {
      try {
        $launchPath = Join-Path $TargetDir $script:M.tt_bat_name
        if (Write-ManagedLauncher $launchPath $launchLines) {
          Write-Ok (Format-Msg $script:M.tt_launcher_ok @($launchPath))
        }
        $pairPath = Join-Path $TargetDir $script:M.tt_pair_bat_name
        if (Write-ManagedLauncher $pairPath $pairBatLines) {
          Write-Ok (Format-Msg $script:M.tt_pair_bat_ok @($pairPath))
        }
      } catch {
        Write-WarnLine (Format-Msg $script:M.tt_dir_readonly_warn @($TargetDir, $RepoDir))
      }
    }
  }
}

function Resolve-ExternalStRoot {
  param(
    [string]$ExplicitRoot = '',
    [bool]$NonInteractiveFlag = $false
  )
  $chosen = Normalize-UserPathInput -Raw $ExplicitRoot
  if (-not $chosen) {
    Write-Step $script:M.ext_scanning
    $interactive = -not $NonInteractiveFlag -and -not [Console]::IsInputRedirected
    $detected = @(Find-ExistingSillyTavernEntries -Interactive $interactive)
    if ($NonInteractiveFlag) {
      if ($detected.Count -ne 1) { throw $script:M.ext_non_interactive_need }
      $chosen = $detected[0].Path
      Write-Ok (Format-Msg $script:M.ext_auto_picked @($chosen))
    } else {
      $gui = Test-CanUseFolderPicker -NonInteractiveFlag $NonInteractiveFlag
      if ($detected.Count) {
        Write-SafeHost -Text $script:M.ext_found_title -Color 'Cyan'
        for ($idx = 0; $idx -lt $detected.Count; $idx++) {
          Write-Host ("  {0}) {1} [{2}]" -f ($idx + 1), $detected[$idx].Path, ($detected[$idx].Sources -join ' / '))
        }
        Write-Host $script:M.ext_found_manual
      } else {
        Write-WarnLine $script:M.ext_not_found_auto
      }
      while ($true) {
        if ($detected.Count) {
          if ($gui) { Write-Host $script:M.st_browse_option }
          $pick = (Read-Host $script:M.ext_choose_prompt).Trim()
          if (-not $pick) { $pick = '1' }
        } elseif ($gui) {
          $pick = (Read-Host $script:M.st_browse_prompt).Trim()
          if (-not $pick) { $pick = 'B' }
        } else { $pick = '0' }
        if ($gui -and $pick -eq 'B') {
          try { $chosen = Show-StFolderPicker } catch {
            $gui = $false
            Write-WarnLine $script:M.st_browse_error
          }
          if (-not $chosen) { continue }
        } elseif ($pick -eq '0') {
          $chosen = Normalize-UserPathInput -Raw (Read-Host $script:M.ext_input_prompt)
        } elseif ($pick -match '^\d+$' -and [int]$pick -ge 1 -and [int]$pick -le $detected.Count) {
          $chosen = $detected[[int]$pick - 1].Path
        } else { throw (Format-Msg $script:M.ext_choose_invalid @($pick)) }
        break
      }
    }
  }

  $item = if ($chosen) { Get-Item -LiteralPath $chosen -Force -ErrorAction SilentlyContinue }
  if (-not ($item -is [IO.DirectoryInfo])) {
    throw (Format-Msg $script:M.ext_dir_missing @($chosen))
  }
  $fullPath = $item.FullName
  if ((Get-StDirectoryKey $fullPath) -eq (Get-ManagedStKey)) { throw $script:M.st_managed }
  if (-not (Test-SillyTavernRoot -Dir $fullPath)) {
    Write-WarnLine (Format-Msg $script:M.ext_dir_warn @($fullPath))
  }
  return $fullPath
}

function Record-ExternalStRoot {
  param([string]$StRoot)
  if ([string]::IsNullOrWhiteSpace($StRoot)) { return }
  $regFile = Get-ExternalRegistryFile
  $regDir = Split-Path -Parent $regFile
  if (-not (Test-Path -LiteralPath $regDir)) {
    New-Item -ItemType Directory -Path $regDir -Force | Out-Null
  }
  $items = New-Object System.Collections.Generic.List[string]
  $seen = New-Object System.Collections.Generic.HashSet[string]
  if (Test-Path -LiteralPath $regFile -PathType Leaf) {
    foreach ($line in [System.IO.File]::ReadAllLines($regFile, [System.Text.Encoding]::UTF8)) {
      $clean = $line.Trim()
      if ($clean -and $seen.Add($clean.ToLowerInvariant())) {
        $items.Add($clean)
      }
    }
  }
  $norm = [System.IO.Path]::GetFullPath($StRoot).TrimEnd('\')
  if ($seen.Add($norm.ToLowerInvariant())) {
    $items.Add($norm)
  }
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($regFile, (($items -join "`n") + "`n"), $utf8NoBom)
}

function Find-ExternalStConfigPath {
  param([string]$StRoot)
  foreach ($c in @((Join-Path $StRoot 'config.yaml'), (Join-Path $StRoot 'config\config.yaml'))) {
    if (Test-Path -LiteralPath $c -PathType Leaf) { return $c }
  }
  return $null
}

function Confirm-ExternalEnableServerPlugins {
  param(
    [string]$StRoot,
    [bool]$NonInteractiveFlag = $false
  )
  $cfgPath = Find-ExternalStConfigPath -StRoot $StRoot
  if (-not $cfgPath) {
    return 'missing'
  }

  $raw = [System.IO.File]::ReadAllText($cfgPath, [System.Text.Encoding]::UTF8)
  if ($raw -match '(?m)^\s*enableServerPlugins\s*:\s*true\b') {
    Write-Ok $script:M.ext_cfg_ok
    return 'already'
  }

  if ($NonInteractiveFlag) {
    return 'noninteractive'
  }

  $ans = (Read-Host $script:M.ext_cfg_need_prompt).Trim()
  if ($ans -and $ans -notmatch '^(?i)y(es)?$') {
    Write-WarnLine $script:M.ext_cfg_skipped
    return 'no'
  }
  Write-Step $script:M.ext_cfg_will_enable
  return 'yes'
}

function Ensure-ExternalEnableServerPlugins {
  param(
    [string]$StRoot,
    [bool]$NonInteractiveFlag = $false,
    [string]$Consent = ''
  )
  if ($Consent -eq 'already' -or $Consent -eq 'no') {
    return
  }
  $cfgPath = Find-ExternalStConfigPath -StRoot $StRoot
  if (-not $cfgPath) {
    Write-WarnLine $script:M.ext_cfg_missing
    return
  }

  $raw = [System.IO.File]::ReadAllText($cfgPath, [System.Text.Encoding]::UTF8)
  if ($raw -match '(?m)^\s*enableServerPlugins\s*:\s*true\b') {
    Write-Ok $script:M.ext_cfg_ok
    return
  }

  if ($Consent -ne 'yes') {
    if ($Consent -eq 'noninteractive' -or $NonInteractiveFlag) {
      Write-WarnLine $script:M.ext_cfg_noninteractive
      return
    }
    $ans = (Read-Host $script:M.ext_cfg_need_prompt).Trim()
    if ($ans -and $ans -notmatch '^(?i)y(es)?$') {
      Write-WarnLine $script:M.ext_cfg_skipped
      return
    }
  }

  $bakPath = "$cfgPath.agy-bak"
  Copy-Item -LiteralPath $cfgPath -Destination $bakPath -Force
  if ($raw -match '(?m)^(\s*)enableServerPlugins\s*:.*$') {
    $updated = [System.Text.RegularExpressions.Regex]::Replace(
      $raw,
      '(?m)^(\s*)enableServerPlugins\s*:.*$',
      '${1}enableServerPlugins: true'
    )
  } else {
    $nl = if ($raw.Contains("`r`n")) { "`r`n" } else { "`n" }
    $suffix = if ($raw.EndsWith("`n")) { '' } else { $nl }
    $updated = $raw + $suffix + 'enableServerPlugins: true' + $nl
  }
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($cfgPath, $updated, $utf8NoBom)
  Write-Ok (Format-Msg $script:M.ext_cfg_updated @($bakPath))
}

function Get-ExternalStListeningPids {
  param([int]$Port)
  $pids = New-Object 'System.Collections.Generic.List[int]'
  if ($Port -lt 1 -or $Port -gt 65535) { return @() }
  try {
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    foreach ($c in @($conns)) {
      if ($null -ne $c -and $c.OwningProcess -gt 0 -and -not $pids.Contains([int]$c.OwningProcess)) {
        $pids.Add([int]$c.OwningProcess)
      }
    }
  } catch {
  }
  if ($pids.Count -eq 0) {
    try {
      $lines = & netstat.exe -ano -p tcp 2>$null
      foreach ($line in @($lines)) {
        if ($line -match ("(?i)^\s*TCP\s+\S+:" + $Port + "\s+\S+\s+LISTENING\s+(\d+)\s*$")) {
          $foundPid = [int]$Matches[1]
          if ($foundPid -gt 0 -and -not $pids.Contains($foundPid)) {
            $pids.Add($foundPid)
          }
        }
      }
    } catch {
    }
  }
  return @($pids.ToArray())
}

function Get-ExternalStMatchingProcessIds {
  param(
    [string]$StRoot,
    [int]$Port = 0,
    $Processes = $null,
    $ListenPids = $null
  )
  if (-not $StRoot) { return @() }
  $normDir = [System.IO.Path]::GetFullPath($StRoot).TrimEnd('\')
  if ($Port -le 0) { $Port = Get-ExternalStPort -StRoot $normDir }
  $lpids = if ($null -ne $ListenPids) { @($ListenPids | ForEach-Object { [int]$_ }) } else { @(Get-ExternalStListeningPids -Port $Port) }
  $procList = if ($null -ne $Processes) {
    @($Processes)
  } else {
    try {
      @(Get-CimInstance -ClassName Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -ieq 'node.exe' })
    } catch {
      @()
    }
  }
  $matched = New-Object 'System.Collections.Generic.List[int]'
  $dirPattern = '(?i)(?:^|[\s\x22''=])' + [regex]::Escape($normDir) + '(?:[\\/]|\x22|''|\s|$)'
  foreach ($p in $procList) {
    if ($null -eq $p) { continue }
    if ($p.PSObject.Properties['Name'] -and $p.Name -and ($p.Name -ine 'node.exe')) { continue }
    $cmd = if ($p.CommandLine) { [string]$p.CommandLine } else { '' }
    if ($cmd -notmatch '(?i)server\.js') { continue }
    $procId = [int]$p.ProcessId
    if ($procId -le 0) { continue }
    $matchesDir = $cmd -match $dirPattern
    $matchesPort = $lpids -contains $procId
    if ($matchesDir -or $matchesPort) {
      if (-not $matched.Contains($procId)) { $matched.Add($procId) }
    }
  }
  return @($matched.ToArray())
}

function Test-ExternalStRunning {
  param(
    [string]$StRoot,
    [int]$Port = 0,
    $Processes = $null,
    $ListenPids = $null
  )
  return (@(Get-ExternalStMatchingProcessIds -StRoot $StRoot -Port $Port -Processes $Processes -ListenPids $ListenPids).Count -gt 0)
}

function Restart-ExternalSillyTavern {
  param(
    [string]$StRoot,
    [int]$Port = 0
  )
  $normDir = [System.IO.Path]::GetFullPath($StRoot).TrimEnd('\')
  if ($Port -le 0) { $Port = Get-ExternalStPort -StRoot $normDir }
  $pids = @(Get-ExternalStMatchingProcessIds -StRoot $normDir -Port $Port)
  foreach ($procId in $pids) {
    Stop-Process -Id $procId -ErrorAction SilentlyContinue
  }
  if ($pids.Count -gt 0) {
    Start-Sleep -Milliseconds 800
    foreach ($procId in $pids) {
      if (Get-Process -Id $procId -ErrorAction SilentlyContinue) {
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
      }
    }
    for ($waitStep = 0; $waitStep -lt 25; $waitStep++) {
      $stillAlive = $false
      foreach ($procId in $pids) {
        if (Get-Process -Id $procId -ErrorAction SilentlyContinue) {
          $stillAlive = $true
          break
        }
      }
      $stillListening = @(Get-ExternalStListeningPids -Port $Port).Count -gt 0
      if (-not $stillAlive -and -not $stillListening) { break }
      Start-Sleep -Milliseconds 200
    }
  }
  if (Test-Path -LiteralPath (Join-Path $normDir 'Start.bat') -PathType Leaf) {
    Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', 'Start.bat') -WorkingDirectory $normDir | Out-Null
  } else {
    Start-Process -FilePath 'cmd.exe' -ArgumentList @('/k', 'node server.js') -WorkingDirectory $normDir | Out-Null
  }
  Write-Ok (Format-Msg $script:M.ext_restart_ok @($Port))
}

function Prompt-ExternalStRestartIfRunning {
  param(
    [string]$StRoot,
    [bool]$NonInteractiveFlag = $false
  )
  if ($NonInteractiveFlag -or [Console]::IsInputRedirected) { return $false }
  $extPort = Get-ExternalStPort -StRoot $StRoot
  if (-not (Test-ExternalStRunning -StRoot $StRoot -Port $extPort)) { return $false }
  $ans = (Read-Host (Format-Msg $script:M.ext_restart_prompt @($extPort))).Trim()
  if ($ans -and $ans -notmatch '^(?i)y(es)?$') {
    Write-WarnLine $script:M.ext_restart_skipped
    return $false
  }
  Restart-ExternalSillyTavern -StRoot $StRoot -Port $extPort
  return $true
}

function Get-PreservedNodePaths {
  param([string]$RepoDir, $TtProf = (Read-TtLauncherProfile))
  Get-NodeDataDir
  Join-Path $env:USERPROFILE '.agy-tavern-node'
  if ($ttProf -and $ttProf.PSObject.Properties['nodeDataDir'] -and [string]$ttProf.nodeDataDir) {
    [string]$ttProf.nodeDataDir
  }
  if (-not $RepoDir) { return }
  $marker = Join-Path $RepoDir '.agy-node-data-path'
  if (Test-Path -LiteralPath $marker -PathType Leaf) {
    [IO.File]::ReadAllText($marker).Trim()
  }
  # Older installers only inherited the data directory from the parent environment.
  if ((Test-Path -LiteralPath (Join-Path $RepoDir 'plugin.json') -PathType Leaf) -and
      -not (Test-Path -LiteralPath $marker)) {
    Get-ChildItem -LiteralPath $RepoDir -File -Recurse -Force -Filter ('node-config' + '.json') |
      ForEach-Object { $_.DirectoryName }
  }
  foreach ($file in @((Get-NodeStartupPath), (Join-Path $RepoDir $script:M.bat_name_node))) {
    try { Assert-RegularPath $file -File } catch { continue }
    if ([IO.File]::Exists($file)) {
      $line = [IO.File]::ReadAllText($file).Replace('%%', '%')
      if ($line -match '--data-dir(?:=|\s+)("[^"]+"|\S+)') {
        $raw = $Matches[1].Trim('"')
        if ([IO.Path]::IsPathRooted($raw)) { $raw } else { Join-Path $RepoDir $raw }
      }
    }
  }
}

function Get-PreservedTtPaths {
  param($Profile)
  if (-not $Profile) { return }
  foreach ($propName in @('preservedPaths', 'protectedTtPaths')) {
    if ($Profile.PSObject.Properties[$propName]) {
      foreach ($path in $Profile.$propName) {
        if ($path) { [IO.Path]::GetFullPath($path) }
      }
    }
  }
  if ($Profile.PSObject.Properties['ttExe'] -and $Profile.ttExe) {
    $app = [IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($Profile.ttExe))
    $app
    Join-Path $app 'data'
  }
  if ($Profile.PSObject.Properties['ttExtDir'] -and $Profile.ttExtDir) {
    $ext = [IO.Path]::GetFullPath($Profile.ttExtDir).TrimEnd('\', '/')
    $parent = [IO.Directory]::GetParent($ext)
    if ($parent) {
      $parent.FullName
      if ($parent.Name -eq 'extensions' -and $parent.Parent -and $parent.Parent.Parent) {
        $parent.Parent.Parent.FullName
      }
    }
  }
}

function Test-ContainsPreservedData {
  param([string]$TargetPath, [string[]]$Paths)
  $parent = [IO.Path]::GetFullPath($TargetPath).TrimEnd('\') + '\'
  foreach ($item in $Paths) {
    if (-not $item) { continue }
    $child = [IO.Path]::GetFullPath($item).TrimEnd('\') + '\'
    if ($child.StartsWith($parent, [StringComparison]::OrdinalIgnoreCase)) { return $true }
  }
  return $false
}

function Remove-PathIfPresent {
  param([string]$TargetPath)
  if ([string]::IsNullOrWhiteSpace($TargetPath)) { return $false }
  if (-not (Test-Path -LiteralPath $TargetPath)) { return $false }
  if (Test-ContainsPreservedData $TargetPath $preservedPaths) {
    Write-WarnLine "Keeping directory containing user data: $TargetPath"
    return $false
  }
  Remove-Item -LiteralPath $TargetPath -Recurse -Force
  Write-Ok (Format-Msg $script:M.uninst_removed @($TargetPath))
  return $true
}

function Write-StandaloneStBat {
  param(
    [string]$TargetPath,
    [string]$ManagedDataDir,
    [int]$StPort = 18765
  )
  $stDir = Join-Path $ManagedDataDir 'sillytavern'
  $dataDir = Join-Path $ManagedDataDir 'tavern-data'
  $cfgPath = Join-Path $ManagedDataDir 'config.yaml'
  $cfgArg = ''
  if (Test-Path -LiteralPath $cfgPath -PathType Leaf) {
    $cfgArg = " --configPath `"$cfgPath`""
  }
  $lines = @(
    '@echo off',
    'chcp 65001 >nul',
    'setlocal',
    "set `"PATH=%ProgramFiles%\nodejs;%ProgramFiles%\Git\cmd;%PATH%`"",
    "cd /d `"$stDir`"",
    "echo $($script:M.bat_standalone_starting)",
    "echo http://127.0.0.1:$StPort/",
    "node server.js$cfgArg --dataRoot `"$dataDir`" --port $StPort",
    'if errorlevel 1 (',
    '  echo.',
    "  echo $($script:M.bat_failed)",
    '  pause',
    ')',
    'endlocal'
  )
  return (Write-ManagedLauncher $TargetPath $lines)
}

function Invoke-AgyTavernUninstall {
  param(
    [string]$InstallDir,
    [string]$ExplicitStRoot = '',
    [bool]$NonInteractiveFlag = $false,
    [bool]$RemoveManagedSt = $false
  )
  Write-Host ''
  Write-Step $script:M.uninst_start
  $removedAny = $false

  # Snapshot all paths before removing any records or launchers.
  $ttState = Read-TtLauncherProfileState
  $ttPaths = @(Get-PreservedTtPaths $ttState.Profile)
  $hasTt = $ttState.Valid -and $ttPaths.Count -and -not $ttState.Profile.PSObject.Properties['preservedPaths']
  $keepTtRecord = $InstallDir -and (Test-ContainsPreservedData $InstallDir $ttPaths)
  $preservedPaths = @(Get-PreservedNodePaths $InstallDir $ttState.Profile) + $ttPaths
  if ($InstallDir -and (Test-Path -LiteralPath (Join-Path $InstallDir '.agy-preserve-tt'))) {
    $preservedPaths += $InstallDir
    $keepTtRecord = $true
  }
  if ($ttState.Exists -and -not $ttPaths.Count) { $preservedPaths += $InstallDir }
  $preservedPaths = @($preservedPaths | Where-Object { $_ } | ForEach-Object { [IO.Path]::GetFullPath($_) })
  $batNames = @($script:M.bat_name_desktop, $script:M.bat_name_cli, $script:M.bat_name_node, $script:M.bat_stop_node,
    $script:M.bat_name_local, $script:M.bat_stop_local)
  $ttNames = @($script:M.tt_bat_name, $script:M.tt_pair_bat_name)
  $desktopDir = Get-NodeDesktopDir
  $managedRoot = Get-ManagedPluginDataDir
  $cliRoot = Get-CliPluginDataDir
  $launcherDirs = @($InstallDir, $desktopDir, $managedRoot, $cliRoot,
    (Join-Path $managedRoot 'sillytavern'), (Join-Path $cliRoot 'sillytavern'))
  foreach ($dir in $launcherDirs) {
    if (-not $dir) { continue }
    foreach ($name in ($batNames + $ttNames)) {
      $path = Join-Path $dir $name
      if (-not (Test-ManagedLauncher $path -AllowMissing) -or
          ($name -in $ttNames -and -not $hasTt -and [IO.File]::Exists($path))) {
        $preservedPaths += $path
      }
    }
  }
  Stop-LocalNode -RepoDir $InstallDir
  # 0. Stop any running Remote ACP Node and clean up its launchers & startup entries (keeps .agy-tavern-node data).
  try {
    Stop-RemoteNode -RepoDir $InstallDir
  } catch {
  }
  foreach ($startupFile in @((Get-NodeStartupPath), (Get-LegacyNodeStartupPath))) {
    if (Remove-ManagedLauncher -TargetPath $startupFile) { $removedAny = $true }
  }

  # 1. Remove Antigravity global plugin dir (never touches other plugins or ~/.gemini config).
  if (Remove-PathIfPresent -TargetPath (Get-GlobalPluginDir)) { $removedAny = $true }

  # 2. Remove launcher bats created in repo dir (and clean up any legacy bats left on Desktop by older versions).
  if ($hasTt) { $batNames += $ttNames }
  foreach ($dir in @($desktopDir, $InstallDir)) {
    if (-not $dir) { continue }
    foreach ($batName in $batNames) {
      if (Remove-ManagedLauncher -TargetPath (Join-Path $dir $batName)) { $removedAny = $true }
    }
  }

  # 2b. Remove ONLY our installer-managed extension folder & companion bats when recorded in a valid tt-launcher.json.
  if ($ttState.Exists -and -not $ttState.Valid) {
    Write-WarnLine $script:M.tt_ext_profile_invalid
  } elseif ($hasTt) {
    $ttProfile = $ttState.Profile
    if ($ttProfile.PSObject.Properties['ttExtDir'] -and [string]$ttProfile.ttExtDir) {
      if (Remove-TtExtensionIfManaged -TargetDir ([string]$ttProfile.ttExtDir)) { $removedAny = $true }
    }
    if ($ttProfile.PSObject.Properties['ttExe'] -and [string]$ttProfile.ttExe) {
      $ttAppDir = Split-Path -Parent ([string]$ttProfile.ttExe)
      if ($ttAppDir -and (Test-Path -LiteralPath $ttAppDir -PathType Container)) {
        foreach ($batName in @($script:M.tt_bat_name, $script:M.tt_pair_bat_name)) {
          try {
            if (Remove-ManagedLauncher -TargetPath (Join-Path $ttAppDir $batName)) { $removedAny = $true }
          } catch {
          }
        }
      }
    }
    if ($ttProfile.PSObject.Properties['firewallRule'] -and [string]$ttProfile.firewallRule -match '^AgyTavernRemoteNode-\d+$') {
      try {
        & netsh.exe advfirewall firewall delete rule name="$([string]$ttProfile.firewallRule)" 2>$null | Out-Null
      } catch {
      }
    }
    # Keep path protection across repeated uninstalls of a shared directory.
    if ($keepTtRecord) {
      # A paths-only record must not trigger TT deployment on the next update.
      Write-TtProfileData @{ preservedPaths = $ttPaths }
    } else {
      [IO.File]::Delete((Get-TtLauncherProfilePath))
    }
    $removedAny = $true
  }

  # 3. Remove ONLY our two plugin folders from any attached external SillyTavern.
  $extRoots = New-Object System.Collections.Generic.List[string]
  $seenExt = New-Object System.Collections.Generic.HashSet[string]
  $regFile = Get-ExternalRegistryFile
  if (Test-Path -LiteralPath $regFile -PathType Leaf) {
    foreach ($line in [System.IO.File]::ReadAllLines($regFile, [System.Text.Encoding]::UTF8)) {
      $clean = $line.Trim()
      if ($clean -and $seenExt.Add($clean.ToLowerInvariant())) {
        $extRoots.Add($clean)
      }
    }
  }
  $explicitNorm = Normalize-UserPathInput -Raw $ExplicitStRoot
  if ($explicitNorm -and $seenExt.Add($explicitNorm.ToLowerInvariant())) {
    $extRoots.Add($explicitNorm)
  }
  foreach ($stRoot in $extRoots) {
    $srvDir = Join-Path $stRoot 'plugins\agy-tavern-bridge'
    $uiDir = Join-Path $stRoot 'data\default-user\extensions\agy-tavern-bridge-ui'
    $globalUi = Join-Path $stRoot 'public\scripts\extensions\third-party\agy-tavern-bridge-ui'
    if (Remove-PathIfPresent -TargetPath $srvDir) { $removedAny = $true }
    if ((Test-Path -LiteralPath $uiDir) -and (Test-Path -LiteralPath $globalUi)) {
      Write-WarnLine (Format-Msg $script:M.client_duplicate_ui @($uiDir, $globalUi))
    } elseif ((Remove-PathIfPresent -TargetPath $uiDir) -or (Remove-PathIfPresent -TargetPath $globalUi)) {
      $removedAny = $true
    }
  }
  if (Remove-PathIfPresent -TargetPath $regFile) { $removedAny = $true }

  # 4. Detect standalone managed SillyTavern (mode 1 default path); default is KEEP, interactive asks user.
  $hasManagedSt = (Test-Path -LiteralPath (Join-Path $managedRoot 'sillytavern') -PathType Container) -or (Test-Path -LiteralPath (Join-Path $managedRoot 'tavern-data') -PathType Container)
  $keepManagedSt = -not $RemoveManagedSt
  if ($hasManagedSt -and -not $RemoveManagedSt -and -not $NonInteractiveFlag -and -not [Console]::IsInputRedirected) {
    Write-Host ''
    Write-Host (Format-Msg $script:M.uninst_managed_found @($managedRoot))
    $rawKeep = Read-Host $script:M.uninst_keep_prompt
    $keepAns = if ($null -ne $rawKeep) { $rawKeep.Trim() } else { '' }
    if ($keepAns -match '^(?i)n(o)?$') {
      $keepManagedSt = $false
    }
  }

  if ($hasManagedSt -and -not $keepManagedSt) {
    if (Remove-PathIfPresent -TargetPath $managedRoot) { $removedAny = $true }
    if (Remove-PathIfPresent -TargetPath $cliRoot) { $removedAny = $true }
  } else {
    $preservedPaths += @($managedRoot, $cliRoot)
    foreach ($dataDir in @($managedRoot, $cliRoot)) {
      $mSrv = Join-Path $dataDir 'sillytavern\plugins\agy-tavern-bridge'
      $mUi = Join-Path $dataDir 'tavern-data\default-user\extensions\agy-tavern-bridge-ui'
      if (Remove-PathIfPresent -TargetPath $mSrv) { $removedAny = $true }
      if (Remove-PathIfPresent -TargetPath $mUi) { $removedAny = $true }
      foreach ($batDir in @((Join-Path $dataDir 'sillytavern'), $dataDir)) {
        foreach ($batName in @($script:M.bat_name_desktop, $script:M.bat_name_cli)) {
          if (Remove-ManagedLauncher -TargetPath (Join-Path $batDir $batName)) { $removedAny = $true }
        }
      }
    }
  }

  # 5. Remove cloned plugin repo dir ONLY if confirmed to be our plugin repo.
  if ($InstallDir -and (Test-Path -LiteralPath $InstallDir -PathType Container)) {
    $hasManifest = Test-Path -LiteralPath (Join-Path $InstallDir 'plugin.json') -PathType Leaf
    $hasScript = Test-Path -LiteralPath (Join-Path $InstallDir 'scripts\setup-windows.ps1') -PathType Leaf
    if (Test-ContainsPreservedData $InstallDir $preservedPaths) {
      Write-WarnLine (Format-Msg $script:M.repo_keep @($InstallDir))
    } elseif ($hasManifest -or $hasScript) {
      $fullInstall = [System.IO.Path]::GetFullPath($InstallDir).TrimEnd('\')
      $fullCwd = [System.IO.Path]::GetFullPath((Get-Location).Path).TrimEnd('\')
      if ($fullCwd.ToLowerInvariant().StartsWith($fullInstall.ToLowerInvariant())) {
        Set-Location -LiteralPath $env:USERPROFILE
      }
      try {
        if (Remove-PathIfPresent -TargetPath $fullInstall) { $removedAny = $true }
      } catch {
        Write-WarnLine (Format-Msg $script:M.uninst_repo_locked @($fullInstall))
      }
    } else {
      Write-WarnLine (Format-Msg $script:M.uninst_skip_repo @($InstallDir))
    }
  }

  if (-not $removedAny) {
    Write-Step $script:M.uninst_nothing
  }
  Write-Host ''
  if ($hasManagedSt -and -not $keepManagedSt) {
    Write-Ok $script:M.uninst_done_with_st
  } else {
    Write-Ok $script:M.uninst_done
    $stEntry = Join-Path $managedRoot 'sillytavern\server.js'
    if ($hasManagedSt -and (Test-Path -LiteralPath $stEntry -PathType Leaf)) {
      $standaloneDir = Join-Path $managedRoot 'sillytavern'
      if (-not (Test-Path -LiteralPath $standaloneDir -PathType Container)) { $standaloneDir = $managedRoot }
      $standaloneBat = Join-Path $standaloneDir $script:M.bat_name_cli
      if (Write-StandaloneStBat -TargetPath $standaloneBat -ManagedDataDir $managedRoot -StPort 18765) {
        Write-Ok (Format-Msg $script:M.uninst_kept_bat @($standaloneBat))
      }
    }
    $managedData = Join-Path $managedRoot 'tavern-data'
    if (Test-Path -LiteralPath $managedData -PathType Container) {
      Write-Host (Format-Msg $script:M.uninst_data_note @($managedData))
    }
  }
}

function Test-PluginRepoDir {
  param([string]$Dir)
  if ([string]::IsNullOrWhiteSpace($Dir)) { return $false }
  if (-not (Test-Path -LiteralPath $Dir -PathType Container)) { return $false }
  $hasPkg = Test-Path -LiteralPath (Join-Path $Dir 'package.json') -PathType Leaf
  $hasManifest = Test-Path -LiteralPath (Join-Path $Dir 'plugin.json') -PathType Leaf
  return ($hasPkg -and $hasManifest)
}

function Resolve-UpdateRepoDir {
  param(
    [string]$ExplicitInstallDir = '',
    [string]$DefaultInstallDir = ''
  )
  if (-not [string]::IsNullOrWhiteSpace($ExplicitInstallDir)) {
    if (Test-PluginRepoDir -Dir $ExplicitInstallDir) {
      return ([System.IO.Path]::GetFullPath($ExplicitInstallDir).TrimEnd('\'))
    }
    return ''
  }
  if ($PSScriptRoot) {
    $scriptParent = Split-Path -Parent $PSScriptRoot
    if (Test-PluginRepoDir -Dir $scriptParent) {
      return ([System.IO.Path]::GetFullPath($scriptParent).TrimEnd('\'))
    }
  }
  $cwd = (Get-Location).Path
  if (Test-PluginRepoDir -Dir $cwd) {
    return ([System.IO.Path]::GetFullPath($cwd).TrimEnd('\'))
  }
  if (Test-PluginRepoDir -Dir $DefaultInstallDir) {
    return ([System.IO.Path]::GetFullPath($DefaultInstallDir).TrimEnd('\'))
  }
  return ''
}

function Get-JsonVersionFromText {
  param([string]$JsonText = '')
  if ([string]::IsNullOrWhiteSpace($JsonText)) { return '' }
  if ($JsonText -match '"version"\s*:\s*"([^"]+)"') {
    return $Matches[1].Trim()
  }
  return ''
}

function Get-JsonVersionFromFile {
  param([string]$FilePath = '')
  if ([string]::IsNullOrWhiteSpace($FilePath)) { return '' }
  if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf)) { return '' }
  try {
    $raw = [System.IO.File]::ReadAllText($FilePath, [System.Text.Encoding]::UTF8)
    return (Get-JsonVersionFromText -JsonText $raw)
  } catch {
    return ''
  }
}

function Get-GitShortCommit {
  param(
    [string]$RepoDir,
    [string]$Ref = 'HEAD'
  )
  if ([string]::IsNullOrWhiteSpace($RepoDir)) { return '' }
  try {
    $out = (& git.exe -C $RepoDir rev-parse --short $Ref 2>$null | Select-Object -First 1)
    if ($LASTEXITCODE -eq 0 -and $out) {
      return ([string]$out).Trim()
    }
  } catch {
  }
  return ''
}

function Format-VersionLabel {
  param(
    [string]$Version = '',
    [string]$Commit = ''
  )
  if ($Version -and $Commit) { return "v$Version ($Commit)" }
  if ($Version) { return "v$Version" }
  if ($Commit) { return "($Commit)" }
  return $script:M.ver_unknown
}

function Get-UpdateVersionSnapshot {
  param(
    [string]$RepoDir,
    [string]$GlobalDir = ''
  )
  $localVer = Get-JsonVersionFromFile -FilePath (Join-Path $RepoDir 'package.json')
  if (-not $localVer) {
    $localVer = Get-JsonVersionFromFile -FilePath (Join-Path $RepoDir 'plugin.json')
  }
  $localCommit = Get-GitShortCommit -RepoDir $RepoDir -Ref 'HEAD'
  $deployedVer = ''
  if ($GlobalDir) {
    $deployedVer = Get-JsonVersionFromFile -FilePath (Join-Path $GlobalDir 'plugin.json')
  }
  if (-not $deployedVer) {
    try {
      $extReg = Get-ExternalRegistryFile
      if (Test-Path -LiteralPath $extReg -PathType Leaf) {
        foreach ($line in [System.IO.File]::ReadLines($extReg)) {
          $stDir = $line.Trim()
          if (-not $stDir) { continue }
          foreach ($rel in @('public\scripts\extensions\third-party\agy-tavern-bridge-ui\manifest.json', 'data\default-user\extensions\agy-tavern-bridge-ui\manifest.json')) {
            $deployedVer = Get-JsonVersionFromFile -FilePath (Join-Path $stDir $rel)
            if ($deployedVer) { break }
          }
          if ($deployedVer) { break }
        }
      }
    } catch {}
  }
  if (-not $deployedVer) {
    foreach ($managed in @((Get-ManagedPluginDataDir), (Get-CliPluginDataDir))) {
      foreach ($rel in @('tavern-data\default-user\extensions\agy-tavern-bridge-ui\manifest.json', 'sillytavern\public\scripts\extensions\third-party\agy-tavern-bridge-ui\manifest.json', 'sillytavern\data\default-user\extensions\agy-tavern-bridge-ui\manifest.json')) {
        $deployedVer = Get-JsonVersionFromFile -FilePath (Join-Path $managed $rel)
        if ($deployedVer) { break }
      }
      if ($deployedVer) { break }
    }
  }
  $deployedTtVer = ''
  try {
    $ttProf = Read-TtLauncherProfile
    $ttExtCand = if ($ttProf -and $ttProf.PSObject.Properties['ttExtDir'] -and $ttProf.ttExtDir) { [string]$ttProf.ttExtDir } else { Get-TtDefaultExtensionDir }
    if ($ttExtCand) {
      $deployedTtVer = Get-JsonVersionFromFile -FilePath (Join-Path $ttExtCand 'manifest.json')
    }
  } catch {}

  $remoteVer = ''
  $remoteCommit = ''
  $behindCount = 0
  $fetchOk = $false
  $upstreamRef = ''

  if (Test-Path -LiteralPath (Join-Path $RepoDir '.git')) {
    try {
      & git.exe -C $RepoDir fetch --quiet 2>$null
      if ($LASTEXITCODE -eq 0) { $fetchOk = $true }
    } catch {
    }

    try {
      $u = (& git.exe -C $RepoDir rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>$null | Select-Object -First 1)
      if ($LASTEXITCODE -eq 0 -and $u) {
        $upstreamRef = ([string]$u).Trim()
      }
    } catch {
    }
    if (-not $upstreamRef) {
      try {
        & git.exe -C $RepoDir rev-parse --verify origin/main 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { $upstreamRef = 'origin/main' }
      } catch {
      }
    }

    if ($upstreamRef) {
      $remoteCommit = Get-GitShortCommit -RepoDir $RepoDir -Ref $upstreamRef
      try {
        $remotePkgLines = & git.exe -C $RepoDir show "${upstreamRef}:package.json" 2>$null
        if ($LASTEXITCODE -eq 0 -and $remotePkgLines) {
          $remoteVer = Get-JsonVersionFromText -JsonText ($remotePkgLines -join "`n")
        }
      } catch {
      }
      try {
        $rawBehind = (& git.exe -C $RepoDir rev-list --count "HEAD..${upstreamRef}" 2>$null | Select-Object -First 1)
        if ($LASTEXITCODE -eq 0 -and $rawBehind -and ([string]$rawBehind).Trim() -match '^\d+$') {
          $behindCount = [int]([string]$rawBehind).Trim()
        }
      } catch {
      }
    }
  }

  $hasRemoteUpdate = ($behindCount -gt 0) -or ([bool]$remoteVer -and [bool]$localVer -and ($remoteVer -ne $localVer))
  $hasDeployedMismatch = ([bool]$deployedVer -and [bool]$localVer -and ($deployedVer -ne $localVer)) -or
    ([bool]$deployedTtVer -and [bool]$localVer -and ($deployedTtVer -ne $localVer))
  $hasUpdate = $hasRemoteUpdate -or $hasDeployedMismatch

  return @{
    LocalVersion = $localVer
    LocalCommit = $localCommit
    LocalLabel = (Format-VersionLabel -Version $localVer -Commit $localCommit)
    DeployedVersion = $deployedVer
    DeployedTtVersion = $deployedTtVer
    RemoteVersion = $remoteVer
    RemoteCommit = $remoteCommit
    RemoteLabel = (Format-VersionLabel -Version $remoteVer -Commit $remoteCommit)
    BehindCount = $behindCount
    FetchOk = $fetchOk
    HasRemoteUpdate = $hasRemoteUpdate
    HasDeployedMismatch = $hasDeployedMismatch
    HasUpdate = $hasUpdate
  }
}

function Wait-ForExitConfirm {
  param([bool]$NonInteractiveFlag = $false)
  if ($NonInteractiveFlag -or [Console]::IsInputRedirected -or ($env:AGY_TAVERN_SETUP_LOAD_ONLY -eq '1')) {
    return
  }
  Write-Host ''
  try {
    [void](Read-Host $script:M.press_enter_exit)
  } catch {
  }
}

function Test-ExistingStBridge {
  if (Test-Path -LiteralPath (Get-GlobalPluginDir) -PathType Container) { return $true }
  if (Test-Path -LiteralPath (Join-Path (Get-ManagedPluginDataDir) 'sillytavern') -PathType Container) { return $true }
  if (Test-Path -LiteralPath (Join-Path (Get-CliPluginDataDir) 'sillytavern') -PathType Container) { return $true }
  $regFile = Get-ExternalRegistryFile
  if (Test-Path -LiteralPath $regFile -PathType Leaf) {
    $rawReg = [System.IO.File]::ReadAllText($regFile, [System.Text.Encoding]::UTF8).Trim()
    if ($rawReg) { return $true }
  }
  return $false
}

function Test-ExistingRemoteNode {
  param([string]$InstallDir = '')
  $cfgName = 'node-config' + '.json'
  if (Test-Path -LiteralPath (Join-Path (Get-NodeDataDir) $cfgName) -PathType Leaf) { return $true }
  if ($InstallDir -and (Test-Path -LiteralPath (Join-Path $InstallDir $script:M.bat_name_node) -PathType Leaf)) { return $true }
  try {
    foreach ($proc in (Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue)) {
      if ($proc.CommandLine -and $proc.CommandLine -match 'dist\\remote-node\\index\.mjs') { return $true }
    }
  } catch {
  }
  return $false
}

function Repair-KnownLockfileDrift {
  param([string]$RepoDir)
  if (-not (Test-Path -LiteralPath (Join-Path $RepoDir 'package-lock.json') -PathType Leaf)) { return }
  & git.exe -C $RepoDir diff --cached --quiet -- package-lock.json
  if ($LASTEXITCODE -ne 0) { return }
  & git.exe -C $RepoDir diff --quiet -- package-lock.json
  if ($LASTEXITCODE -ne 1) { return }
  $summary = & git.exe -C $RepoDir diff --summary -- package-lock.json
  if ($LASTEXITCODE -ne 0 -or $summary) { return }
  $headBlob = & git.exe -C $RepoDir rev-parse --verify HEAD:package-lock.json
  if ($LASTEXITCODE -ne 0) { return }
  $workBlob = & git.exe -C $RepoDir hash-object -- package-lock.json
  if ($LASTEXITCODE -ne 0) { return }
  # Only the root Apache-2.0 license line differs in these exact blob pairs.
  $known = @(
    '0ae69b68286e0d29ddc69c4b8dedeba505b7872a:c1c33e6973c183503c5a22231fae0b3c8ebb97b4'
    '2f264e73fcdc56141a0caf1b40a16e462acb957e:26847309cda2a01b9cbac5999ee92fa353f009ab'
    '199553045b65c4cd7cfb2a6bb7ebbe54e0199ab1:5802d088a2b7f0224ed5f5f2ef2d1e01ae43e266'
  )
  if ($known -notcontains "$($headBlob):$workBlob") { return }
  & git.exe -C $RepoDir checkout -- package-lock.json
  if ($LASTEXITCODE -ne 0) { throw 'Cannot restore package-lock.json.' }
  Write-Ok $script:M.lock_repaired
}

function Install-RepoDependencies {
  param([string]$RepoDir)
  Write-Step $script:M.npm_installing
  Push-Location -LiteralPath $RepoDir
  try {
    if (Test-Path -LiteralPath 'package-lock.json' -PathType Leaf) {
      & npm.cmd ci --include=dev --no-audit --no-fund
    } else {
      & npm.cmd install --no-audit --no-fund
    }
    if ($LASTEXITCODE -ne 0) { throw (Format-Msg $script:M.deps_failed @($LASTEXITCODE)) }
  } finally {
    Pop-Location
  }
}

function Invoke-AgyTavernUpdate {
  param(
    [string]$ExplicitInstallDir = '',
    [string]$DefaultInstallDir = '',
    [string]$ExplicitStRoot = '',
    [string]$ExplicitTtExe = '',
    [bool]$NonInteractiveFlag = $false,
    [string]$ClientMode = ''
  )
  $ttProfile = Read-TtLauncherProfile
  $installProfileFile = Join-Path (Get-ManagedPluginDataDir) 'install-profile.json'
  if (-not $ClientMode -and -not (Test-Path -LiteralPath $installProfileFile -PathType Leaf) -and $ttProfile -and $ttProfile.PSObject.Properties['clientMode'] -and $ttProfile.clientMode -eq 'remote-only') {
    $ClientMode = 'remote-only'
  }
  $ClientMode = Resolve-ClientMode -ExplicitMode $ClientMode
  $candidateDir = if ($ExplicitInstallDir) { $ExplicitInstallDir } else { $DefaultInstallDir }
  if ($ClientMode -ne 'remote-only' -and -not $ExplicitStRoot -and -not (Test-ExistingStBridge) -and -not (Test-ExistingTtInstall) -and (Test-ExistingRemoteNode -InstallDir $candidateDir)) {
    Write-Host ''
    Write-Step $script:M.node_update_routed
    $repoDir = Resolve-UpdateRepoDir -ExplicitInstallDir $ExplicitInstallDir -DefaultInstallDir $DefaultInstallDir
    if (-not $repoDir) { $repoDir = $candidateDir }
    Ensure-NodeJs
    Ensure-Git
    Update-RemoteNode -RepoDir $repoDir
    return
  }
  Write-Host ''
  Write-Step $script:M.update_start

  $repoDir = Resolve-UpdateRepoDir -ExplicitInstallDir $ExplicitInstallDir -DefaultInstallDir $DefaultInstallDir
  if (-not $repoDir) {
    $shown = if ($ExplicitInstallDir) { $ExplicitInstallDir } else { $DefaultInstallDir }
    throw (Format-Msg $script:M.update_repo_missing @($shown))
  }

  Ensure-NodeJs
  Ensure-Git

  Write-Step $script:M.update_checking
  $globalDir = Get-GlobalPluginDir
  $snap = Get-UpdateVersionSnapshot -RepoDir $repoDir -GlobalDir $globalDir

  Write-Host ''
  Write-Host (Format-Msg $script:M.update_ver_local @($snap.LocalLabel))
  if ($snap.DeployedVersion) {
    Write-Host (Format-Msg $script:M.update_ver_deployed @($snap.DeployedVersion))
  }
  if ($snap.DeployedTtVersion) {
    Write-Host (Format-Msg $script:M.update_ver_deployed_tt @($snap.DeployedTtVersion))
  }
  if ($snap.RemoteLabel -ne $script:M.ver_unknown) {
    if ($snap.BehindCount -gt 0) {
      Write-Host (Format-Msg $script:M.update_ver_remote_behind @($snap.RemoteLabel, $snap.BehindCount))
    } else {
      Write-Host (Format-Msg $script:M.update_ver_remote @($snap.RemoteLabel))
    }
  } else {
    Write-WarnLine $script:M.update_check_unknown
  }

  if (-not $NonInteractiveFlag -and -not [Console]::IsInputRedirected) {
    Write-Host ''
    if ($snap.HasUpdate) {
      $ans = (Read-Host $script:M.update_confirm_new).Trim()
      if ($ans -match '^(?i)n(o)?$') {
        Write-Step $script:M.update_cancelled
        return
      }
    } elseif ($snap.FetchOk) {
      Write-Ok (Format-Msg $script:M.update_already_latest @($snap.LocalLabel))
      $ans = (Read-Host $script:M.update_confirm_force).Trim()
      if ($ans -notmatch '^(?i)y(es)?$') {
        Write-Step $script:M.update_cancelled
        return
      }
    } else {
      $ans = (Read-Host $script:M.update_retry).Trim()
      if ($ans -match '^(?i)n(o)?$') {
        Write-Step $script:M.update_cancelled
        return
      }
    }
  }

  $ClientMode = Ensure-ClientAgy $ClientMode (-not $NonInteractiveFlag -and -not [Console]::IsInputRedirected)
  if (Test-Path -LiteralPath (Join-Path $repoDir '.git')) {
    Write-Step (Format-Msg $script:M.repo_updating @($repoDir))
    Repair-KnownLockfileDrift -RepoDir $repoDir
    & git.exe -C $repoDir pull --ff-only
    if ($LASTEXITCODE -ne 0) { throw $script:M.pull_failed }
  }

  $updatedAny = $false
  $updatedDesktop = $false

  Install-RepoDependencies -RepoDir $repoDir
  Push-Location -LiteralPath $repoDir
  try {
    Write-Step $script:M.build_only_running
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) {
      throw (Format-Msg $script:M.build_err @($LASTEXITCODE))
    }

    # 1. Desktop global plugin dir (also updates managed ST bridge assets and validates plugin).
    $hasDesktop = Test-Path -LiteralPath $globalDir -PathType Container
    if ($hasDesktop -and $ClientMode -eq 'remote-only') {
      Write-Step $script:M.client_skip_desktop
    } elseif ($hasDesktop) {
      Write-Step $script:M.update_desktop_sync
      & npm.cmd run deploy
      if ($LASTEXITCODE -ne 0) {
        throw (Format-Msg $script:M.deploy_err @($LASTEXITCODE))
      }
      Write-Ok $script:M.update_desktop_ok
      $updatedDesktop = $true
      $updatedAny = $true
    }

    # 2. Standalone managed SillyTavern (CLI mode) without changing port or desktop shortcuts.
    $managedRoot = Get-ManagedPluginDataDir
    $cliRoot = Get-CliPluginDataDir
    $hasManagedSt = (Test-Path -LiteralPath (Join-Path $managedRoot 'sillytavern') -PathType Container) -or (Test-Path -LiteralPath (Join-Path $cliRoot 'sillytavern') -PathType Container)
    if ($hasManagedSt -and -not $updatedDesktop) {
      Write-Step $script:M.update_managed_sync
      & node.exe dist\launcher\index.mjs --install-only
      if ($LASTEXITCODE -ne 0) {
        throw (Format-Msg $script:M.st_install_err @($LASTEXITCODE))
      }
      Write-Ok $script:M.update_managed_ok
      $updatedAny = $true
    }

    # 3. Any attached external SillyTavern directories.
    $extRoots = New-Object System.Collections.Generic.List[string]
    $seenExt = New-Object System.Collections.Generic.HashSet[string]
    $regFile = Get-ExternalRegistryFile
    if (Test-Path -LiteralPath $regFile -PathType Leaf) {
      foreach ($line in [System.IO.File]::ReadAllLines($regFile, [System.Text.Encoding]::UTF8)) {
        $clean = $line.Trim()
        if ($clean -and $seenExt.Add($clean.ToLowerInvariant())) {
          $extRoots.Add($clean)
        }
      }
    }
    $explicitNorm = Normalize-UserPathInput -Raw $ExplicitStRoot
    if ($explicitNorm -and $seenExt.Add($explicitNorm.ToLowerInvariant())) {
      $extRoots.Add($explicitNorm)
    }
    $updatedExtRoots = New-Object 'System.Collections.Generic.List[string]'
    foreach ($stRoot in $extRoots) {
      if (-not (Test-Path -LiteralPath $stRoot -PathType Container)) {
        Write-WarnLine (Format-Msg $script:M.update_ext_missing @($stRoot))
        continue
      }
      Write-Step (Format-Msg $script:M.update_ext_sync @($stRoot))
      & node.exe scripts\export-st-bundle.mjs --st-root $stRoot --quiet
      if ($LASTEXITCODE -ne 0) {
        throw (Format-Msg $script:M.ext_export_err @($LASTEXITCODE))
      }
      Write-Ok (Format-Msg $script:M.update_ext_ok @($stRoot))
      $updatedExtRoots.Add($stRoot)
      $updatedAny = $true
    }

    if ($updatedAny) { Write-LocalNodeLaunchers -RepoDir $repoDir }

    # 4. Attached local TauriTavern extension & companion launcher (preserves custom port & TT path).
    if ($ttProfile -and $ttProfile.PSObject.Properties['ttExtDir'] -and [string]$ttProfile.ttExtDir) {
      Write-Step (Format-Msg $script:M.tt_update_sync @([string]$ttProfile.ttExtDir))
      Install-TtExtensionAssets -RepoDir $repoDir -TargetExtDir ([string]$ttProfile.ttExtDir)
      $savedTtExe = if ($ttProfile.PSObject.Properties['ttExe'] -and [string]$ttProfile.ttExe) { [string]$ttProfile.ttExe } else { '' }
      $savedTtAppDir = if ($savedTtExe) { Split-Path -Parent $savedTtExe } else { '' }
      $savedNodePort = if ($ttProfile.PSObject.Properties['nodePort']) { [int]$ttProfile.nodePort } else { 0 }
      $savedNodeData = if ($ttProfile.PSObject.Properties['nodeDataDir'] -and [string]$ttProfile.nodeDataDir) { [string]$ttProfile.nodeDataDir } else { '' }
      $savedEndpoint = if ($ttProfile.PSObject.Properties['endpoint'] -and [string]$ttProfile.endpoint) { [string]$ttProfile.endpoint } else { '' }
      $savedBindHost = if ($ttProfile.PSObject.Properties['bindHost'] -and [string]$ttProfile.bindHost) { [string]$ttProfile.bindHost } else { '' }
      $savedNetMode = if ($ttProfile.PSObject.Properties['netMode'] -and [string]$ttProfile.netMode) { [string]$ttProfile.netMode } else { 'local' }
      $savedFwRule = if ($ttProfile.PSObject.Properties['firewallRule'] -and [string]$ttProfile.firewallRule) { [string]$ttProfile.firewallRule } else { '' }
      if ($ClientMode -ne 'remote-only') {
        $upgradedTtFromRemote = $false
        $initCertPath = ''
        if (-not $savedTtExe) {
          $savedTtExe = Resolve-TauriTavernExe -ExplicitExe $ExplicitTtExe -NonInteractiveFlag $NonInteractiveFlag
          $savedTtAppDir = if ($savedTtExe) { Split-Path -Parent $savedTtExe } else { '' }
        }
        if ($savedNodePort -le 0 -or -not $savedNodeData -or -not $savedEndpoint -or -not $savedBindHost) {
          # Upgrading from remote-only to full requires full companion node initialization.
          $upgradedTtFromRemote = $true
          $initPort = Resolve-TtNodePort -PresetPort 0 -NonInteractiveFlag $NonInteractiveFlag
          $initNet = Resolve-TtNetworkAccess -NodePort $initPort -NonInteractiveFlag $NonInteractiveFlag
          $initDataDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath((Get-NodeDataDir))
          $dataMarker = Join-Path $repoDir '.agy-node-data-path'
          if (-not (Test-Path -LiteralPath $dataMarker) -or -not ((Get-Item -LiteralPath $dataMarker -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            [IO.File]::WriteAllText($dataMarker, $initDataDir, (New-Object Text.UTF8Encoding($false)))
          }
          Save-NodePairMeta -InstallDir $repoDir -BindHost $initNet.BindHost -NodePort $initPort -Endpoint $initNet.Endpoint -NodeName '' -CertPath $initNet.CertPath -NodeDataDir $initDataDir
          $initFw = ''
          if ($initNet.NetMode -eq 'lan') {
            $initFw = Try-AddNodeFirewallRule -NodePort $initPort -NonInteractiveFlag $NonInteractiveFlag -NetMode 'lan' -PassThru
          }
          $savedNodePort = $initPort
          $savedNodeData = $initDataDir
          $savedEndpoint = $initNet.Endpoint
          $savedBindHost = $initNet.BindHost
          $savedNetMode = $initNet.NetMode
          $initCertPath = $initNet.CertPath
          if ($initFw) { $savedFwRule = $initFw }
        }
        Save-TtLauncherProfile -TtExe $savedTtExe -TtExtDir ([string]$ttProfile.ttExtDir) -RepoDir $repoDir -BindHost $savedBindHost -NodePort $savedNodePort -NodeDataDir $savedNodeData -Endpoint $savedEndpoint -NetMode $savedNetMode -FirewallRule $savedFwRule -ClientMode $ClientMode
        Write-TtCompanionLauncher -RepoDir $repoDir -TargetDir $savedTtAppDir -NodeDataDir $savedNodeData
        Write-Ok $script:M.tt_update_ok
        if ($upgradedTtFromRemote) {
          $updateInteractive = -not $NonInteractiveFlag -and -not [Console]::IsInputRedirected
          if ($updateInteractive) {
            $ttPairUri = Invoke-NodePair -InstallDir $repoDir -NodePort $savedNodePort -Endpoint $savedEndpoint -NodeName '' -CertPath $initCertPath -NodeDataDir $savedNodeData
            if ($ttPairUri) {
              Write-Ok $script:M.node_pair_ok
              Show-NodePair -Uri $ttPairUri -Interactive $true
            } else {
              Write-WarnLine $script:M.tt_pair_retry_hint
            }
          } else {
            Write-Step $script:M.tt_pair_noninteractive
          }
        }
        try {
          $runningTtNodes = @(Get-RunningRemoteNode -RepoDir $repoDir)
          if ($runningTtNodes.Count -gt 0) {
            Write-WarnLine $script:M.tt_update_node_running
          }
        } catch {
        }
      } else {
        Save-TtLauncherProfile -TtExe $savedTtExe -TtExtDir ([string]$ttProfile.ttExtDir) -RepoDir $repoDir -ClientMode $ClientMode
      }
      $updatedAny = $true
    }
  } finally {
    Pop-Location
  }

  $afterVer = Get-JsonVersionFromFile -FilePath (Join-Path $repoDir 'package.json')
  if (-not $afterVer) {
    $afterVer = Get-JsonVersionFromFile -FilePath (Join-Path $repoDir 'plugin.json')
  }
  $afterCommit = Get-GitShortCommit -RepoDir $repoDir -Ref 'HEAD'
  $afterLabel = Format-VersionLabel -Version $afterVer -Commit $afterCommit

  foreach ($extRoot in $updatedExtRoots) {
    Prompt-ExternalStRestartIfRunning -StRoot $extRoot -NonInteractiveFlag $NonInteractiveFlag | Out-Null
  }

  Write-Host ''
  if (-not $updatedAny) {
    Write-WarnLine $script:M.update_no_target
  } else {
    Save-InstallProfile $ClientMode
  }
  Write-Ok $script:M.update_done
  if ($snap.LocalLabel -ne $afterLabel) {
    Write-Ok (Format-Msg $script:M.update_ver_result @($snap.LocalLabel, $afterLabel))
  } else {
    Write-Ok (Format-Msg $script:M.update_ver_result_same @($afterLabel))
  }
}

function Stop-LocalNode {
  param([string]$RepoDir)
  $entry = Join-Path $RepoDir 'dist\local-node\index.mjs'
  if (-not [IO.File]::Exists($entry)) { return }
  $data = if ($env:AGY_TAVERN_PLUGIN_DATA) { $env:AGY_TAVERN_PLUGIN_DATA }
          elseif ($env:PLUGIN_DATA) { $env:PLUGIN_DATA }
          else { Get-ManagedPluginDataDir }
  if (-not [IO.File]::Exists((Join-Path $data 'embedded-node\service.lock'))) { return }
  $nodeExe = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
  & $nodeExe $entry stop --force
  if ($LASTEXITCODE -ne 0) { throw $script:M.bat_failed }
}

function Write-LocalNodeLaunchers {
  param([string]$RepoDir)
  $nodeExe = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
  $common = @(
    '@echo off'
    'chcp 65001 >nul'
    'setlocal DisableDelayedExpansion'
    'set "PATH=%LOCALAPPDATA%\agy\bin;%ProgramFiles%\nodejs;%ProgramFiles%\Git\cmd;%PATH%"'
    ('set "AGY_NODE={0}"' -f $nodeExe.Replace('%', '%%'))
    'if not exist "%AGY_NODE%" set "AGY_NODE=node.exe"'
    'set "ENTRY=%~dp0dist\local-node\index.mjs"'
    'if exist "%ENTRY%" goto run'
    "echo $($script:M.bat_local_missing)"
    'set "rc=1"'
    'goto done'
    ':run'
  )
  $finish = @(
    ':done'
    'if not "%AGY_LOCAL_NODE_BAT_NONINTERACTIVE%"=="1" pause'
    'exit /b %rc%'
  )
  $start = $common + @(
    '"%AGY_NODE%" "%ENTRY%" start'
    'set "rc=%errorlevel%"'
  ) + $finish
  $stop = $common + @(
    '"%AGY_NODE%" "%ENTRY%" stop'
    'set "rc=%errorlevel%"'
    'if not "%rc%"=="2" goto done'
    'if "%AGY_LOCAL_NODE_BAT_NONINTERACTIVE%"=="1" goto done'
    'set "rc=0"'
    'set "AGY_CONFIRM="'
    ('set /p "AGY_CONFIRM={0} "' -f $script:M.bat_local_force)
    'powershell.exe -NoProfile -Command "if ($env:AGY_CONFIRM -notin ''y'',''yes'') { exit 1 }"'
    'if errorlevel 1 goto done'
    '"%AGY_NODE%" "%ENTRY%" stop --force'
    'set "rc=%errorlevel%"'
  ) + $finish
  [void](Write-ManagedLauncher (Join-Path $RepoDir $script:M.bat_name_local) $start)
  [void](Write-ManagedLauncher (Join-Path $RepoDir $script:M.bat_stop_local) $stop)
}

function Write-LauncherBat {
  param(
    [string]$TargetPath,
    [string]$RepoDir,
    [int]$CustomPort = 0
  )
  $portArg = ''
  if ($CustomPort -ge 1 -and $CustomPort -le 65535) {
    $portArg = " --port $CustomPort"
  }
  $lines = @(
    '@echo off',
    'chcp 65001 >nul',
    'setlocal',
    "set `"PATH=%LOCALAPPDATA%\agy\bin;%ProgramFiles%\nodejs;%ProgramFiles%\Git\cmd;%PATH%`"",
    "cd /d `"$RepoDir`"",
    "echo $($script:M.bat_starting)",
    "node dist\launcher\index.mjs --headless-acp$portArg",
    'if errorlevel 1 (',
    '  echo.',
    "  echo $($script:M.bat_failed)",
    '  pause',
    ')',
    'endlocal'
  )
  return (Write-ManagedLauncher $TargetPath $lines)
}

function Test-PortInUse {
  param([int]$Port)
  try {
    $props = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties()
    foreach ($ep in $props.GetActiveTcpListeners()) {
      if ($ep.Port -eq $Port) { return $true }
    }
  } catch {
  }
  $listener = $null
  try {
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
    $listener.Start()
    return $false
  } catch {
    return $true
  } finally {
    if ($listener) {
      try { $listener.Stop() } catch {}
    }
  }
}

function Get-RandomHighPort {
  for ($attempt = 0; $attempt -lt 50; $attempt++) {
    $p = Get-Random -Minimum 10001 -Maximum 60000
    if (-not (Test-PortInUse -Port $p)) {
      return $p
    }
  }
  return 18765
}

function Resolve-StandalonePort {
  param(
    [int]$PresetPort = 0,
    [bool]$NonInteractiveFlag = $false
  )
  if ($NonInteractiveFlag -or [Console]::IsInputRedirected) {
    if ($PresetPort -ge 1 -and $PresetPort -le 65535) {
      return $PresetPort
    }
    return (Get-RandomHighPort)
  }

  if ($PresetPort -ge 1 -and $PresetPort -le 65535) {
    if (-not (Test-PortInUse -Port $PresetPort)) {
      return $PresetPort
    }
    Write-WarnLine (Format-Msg $script:M.port_conflict @($PresetPort))
  }

  while ($true) {
    $raw = Read-Host $script:M.port_prompt
    $val = if ($null -ne $raw) { $raw.Trim() } else { '' }
    if (-not $val) {
      return (Get-RandomHighPort)
    }
    if ($val -notmatch '^\d+$') {
      Write-WarnLine (Format-Msg $script:M.port_err @($val))
      continue
    }
    $num = [int]$val
    if ($num -lt 1 -or $num -gt 65535) {
      Write-WarnLine (Format-Msg $script:M.port_err @($val))
      continue
    }
    if (Test-PortInUse -Port $num) {
      Write-WarnLine (Format-Msg $script:M.port_conflict @($num))
      continue
    }
    return $num
  }
}

function Get-ExternalStPort {
  param([string]$StRoot)
  foreach ($c in @((Join-Path $StRoot 'config.yaml'), (Join-Path $StRoot 'config\config.yaml'))) {
    if (Test-Path -LiteralPath $c -PathType Leaf) {
      try {
        $raw = [System.IO.File]::ReadAllText($c, [System.Text.Encoding]::UTF8)
        if ($raw -match '(?m)^\s*port\s*:\s*(\d+)\b') {
          return [int]$Matches[1]
        }
      } catch {
      }
    }
  }
  return 8000
}

function Write-ManagedPathsSummary {
  param([string]$RepoDir)
  $pluginData = Get-ManagedPluginDataDir
  $stApp = Join-Path $pluginData 'sillytavern'
  $stData = Join-Path $pluginData 'tavern-data'
  Write-Host ''
  Write-SafeHost -Text $script:M.paths_title -Color 'Cyan'
  Write-Host (Format-Msg $script:M.path_repo @($RepoDir))
  Write-Host (Format-Msg $script:M.path_st_app @($stApp))
  Write-Host (Format-Msg $script:M.path_st_data @($stData))
}

function Get-NodeDataDir {
  if ($env:AGY_REMOTE_NODE_DATA_DIR) { return $env:AGY_REMOTE_NODE_DATA_DIR }
  return (Join-Path $env:USERPROFILE '.agy-tavern-node')
}

function Get-NodeVpnIp {
  param($Adapters = $null)
  if ($null -eq $Adapters) {
    try {
      $tsCmd = Get-Command tailscale.exe -ErrorAction SilentlyContinue
      if (-not $tsCmd) { $tsCmd = Get-Command tailscale -ErrorAction SilentlyContinue }
      if ($tsCmd) {
        $tsOut = (& $tsCmd.Source ip -4 2>$null | Select-Object -First 1)
        if ($tsOut) {
          $tsTrim = $tsOut.Trim()
          if ($tsTrim -match '^\d+\.\d+\.\d+\.\d+$') { return $tsTrim }
        }
      }
    } catch {
    }
  }

  try {
    $nics = if ($null -ne $Adapters) { $Adapters } else { [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() }
    # Generic virtual, wintun and tap-windows drivers neither identify nor disqualify a mesh VPN.
    $exclude = '^uu|uu\b|netease|clash|mihomo|v2ray|sing-box|meta|leigod|netch|radmin|hamachi|vethernet|wsl|docker|hyper-v|vmware|virtualbox|vbox|bluetooth|loopback|' + $script:M.node_accelerator
    foreach ($nic in $nics) {
      if ([string]$nic.OperationalStatus -ne 'Up') { continue }
      if ($nic.Name -match $exclude -or $nic.Description -match $exclude) { continue }
      $name = ($nic.Name + ' ' + $nic.Description).ToLowerInvariant()
      if ($name -notmatch 'tailscale|wireguard|zerotier|easytier|nebula|headscale') { continue }
      foreach ($ua in $nic.GetIPProperties().UnicastAddresses) {
        if ([string]$ua.Address.AddressFamily -eq 'InterNetwork') {
          $ip = $ua.Address.ToString()
          if ($ip -notmatch '^127\.') { return $ip }
        }
      }
    }
  } catch {
  }
  return ''
}

function Get-NodeLanIp {
  param($Adapters = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces())
  $metrics = @{}
  try {
    $routes = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction Stop |
      Sort-Object { [int64]$_.RouteMetric + [int64]$_.InterfaceMetric }
    foreach ($route in $routes) {
      $index = [int]$route.InterfaceIndex
      if (-not $metrics.ContainsKey($index)) {
        $metrics[$index] = [int64]$route.RouteMetric + [int64]$route.InterfaceMetric
      }
    }
  } catch {
    # NetTCPIP can be unavailable.
  }

  $exclude = 'tailscale|wireguard|zerotier|vethernet|wsl|docker|hyper-v|vmware|virtualbox|vbox|wintun|tap-windows|clash|mihomo|sing-box|meta|radmin|hamachi|netch|leigod|^uu$|uu\b|virtual|' + $script:M.node_accelerator
  $candidates = foreach ($nic in $Adapters) {
    if ($nic.OperationalStatus -ne 'Up' -or $nic.NetworkInterfaceType -eq 'Loopback') { continue }
    if ($nic.Name -match $exclude -or $nic.Description -match $exclude) { continue }
    try {
      $props = $nic.GetIPProperties()
      $index = [int]$props.GetIPv4Properties().Index
      $metric = if ($metrics.ContainsKey($index)) { $metrics[$index] } else { [int64]::MaxValue }
      $physical = $nic.NetworkInterfaceType -in @('Ethernet', 'Wireless80211', 'GigabitEthernet', 'FastEthernetT', 'FastEthernetFx')
      $gateway = $props.GatewayAddresses.Count -gt 0 -and @($props.GatewayAddresses | Where-Object {
        $_.Address.AddressFamily -eq 'InterNetwork' -and $_.Address.ToString() -ne '0.0.0.0'
      }).Count -gt 0
      foreach ($ua in $props.UnicastAddresses) {
        if ($ua.Address.AddressFamily -ne 'InterNetwork') { continue }
        $ip = $ua.Address.ToString()
        if ($ip -match '^(127|169\.254|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.') { continue }
        [pscustomobject]@{
          IP = $ip
          Metric = $metric
          Secondary = -not ($physical -and $gateway)
          OtherSubnet = $ip -notmatch '^192\.168\.'
        }
      }
    } catch {
      # Ignore an adapter that disappeared or has no IPv4 properties.
    }
  }
  $best = $candidates | Sort-Object Metric, Secondary, OtherSubnet | Select-Object -First 1
  return [string]$best.IP
}

function Read-NodeLanIp {
  param([string]$Detected)
  $prompt = if ($Detected) { Format-Msg $script:M.node_lan_prompt @($Detected) } else { $script:M.node_lan_missing }
  while ($true) {
    $value = (Read-Host $prompt).Trim()
    if (-not $value -and $Detected) { return $Detected }
    $address = $null
    if ($value -match '^\d{1,3}(\.\d{1,3}){3}$' -and [ipaddress]::TryParse($value, [ref]$address)) {
      return $address.ToString()
    }
    Write-WarnLine $script:M.node_lan_missing
  }
}

function Get-PortListenerInfo {
  param([int]$Port)
  $pids = New-Object System.Collections.Generic.HashSet[int]
  try {
    foreach ($conn in (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop)) {
      if ($conn.OwningProcess -gt 0) { [void]$pids.Add([int]$conn.OwningProcess) }
    }
  } catch {
    try {
      foreach ($line in (& netstat.exe -ano -p tcp 2>$null)) {
        if ($line -match (':' + $Port + '\s+\S+\s+LISTENING\s+(\d+)\s*$')) {
          [void]$pids.Add([int]$Matches[1])
        }
      }
    } catch {
    }
  }
  if ($pids.Count -eq 0) {
    return @{ OwnNodeOnly = $false; OwnerName = '' }
  }
  $allOwnNode = $true
  $otherOwner = ''
  $firstOwner = ''
  foreach ($ownerPid in $pids) {
    $procName = ''
    $cmdLine = ''
    try {
      $p = Get-Process -Id $ownerPid -ErrorAction Stop
      $procName = $p.ProcessName
    } catch {
    }
    if ($procName -and -not $firstOwner) { $firstOwner = $procName }
    try {
      $cim = Get-CimInstance Win32_Process -Filter ("ProcessId = " + $ownerPid) -ErrorAction Stop
      if ($cim) {
        if (-not $procName -and $cim.Name) { $procName = $cim.Name }
        $cmdLine = [string]$cim.CommandLine
      }
    } catch {
    }
    $isOwn = ($procName -match '^(?i)node(\.exe)?$') -and ($cmdLine -match 'dist\\remote-node\\index\.mjs')
    if (-not $isOwn) {
      $allOwnNode = $false
      if ($procName -and -not $otherOwner) { $otherOwner = $procName }
    }
  }
  return @{
    OwnNodeOnly = $allOwnNode
    OwnerName = if ($otherOwner) { $otherOwner } else { $firstOwner }
  }
}

function Read-NodePort {
  while ($true) {
    $value = (Read-Host $script:M.node_port_prompt).Trim()
    if (-not $value) { $value = '18767' }
    $number = 0
    if ($value -notmatch '^\d+$' -or -not [int]::TryParse($value, [ref]$number) -or $number -lt 1 -or $number -gt 65535) {
      Write-WarnLine (Format-Msg $script:M.port_err @($value))
    } elseif (Test-PortInUse -Port $number) {
      $listenerInfo = Get-PortListenerInfo -Port $number
      if ($listenerInfo.OwnNodeOnly) {
        Write-Step (Format-Msg $script:M.node_port_self @($number))
        return $number
      } elseif ($listenerInfo.OwnerName) {
        Write-WarnLine (Format-Msg $script:M.node_port_conflict_owner @($number, $listenerInfo.OwnerName))
      } else {
        Write-WarnLine (Format-Msg $script:M.port_conflict @($number))
      }
    } else {
      return $number
    }
  }
}

function Get-NodePublicIp {
  param([string]$PresetIp = '')
  if ($PresetIp) { return $PresetIp.Trim() }
  $webParams = Get-SetupWebParams
  foreach ($url in @('https://api.ipify.org', 'https://ifconfig.me/ip')) {
    try {
      $resp = Invoke-WebRequest @webParams -Uri $url -UseBasicParsing -TimeoutSec 4
      $val = ([string]$resp.Content).Trim()
      if ($val -match '^\d+\.\d+\.\d+\.\d+$') { return $val }
    } catch {
    }
  }
  return ''
}

function Find-OpenSslExe {
  $cmd = Get-Command openssl.exe -ErrorAction SilentlyContinue
  if (-not $cmd) { $cmd = Get-Command openssl -ErrorAction SilentlyContinue }
  if ($cmd -and $cmd.Source) { return $cmd.Source }
  foreach ($cand in @(
    (Join-Path $env:ProgramFiles 'Git\usr\bin\openssl.exe'),
    (Join-Path $env:ProgramFiles 'Git\mingw64\bin\openssl.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Git\usr\bin\openssl.exe')
  )) {
    if ($cand -and (Test-Path -LiteralPath $cand -PathType Leaf)) { return $cand }
  }
  return ''
}

function New-NodeSelfSignedCert {
  param([string]$SanIp)
  $parsedIp = $null
  if ($SanIp -notmatch '\A[0-9]+(\.[0-9]+){3}\z' -or -not [ipaddress]::TryParse($SanIp, [ref]$parsedIp) -or $parsedIp.ToString() -ne $SanIp) {
    throw 'Invalid IPv4 address for certificate SAN.'
  }
  $nodeData = Get-NodeDataDir
  $tlsDir = Join-Path $nodeData 'tls'
  if (-not (Test-Path -LiteralPath $tlsDir)) {
    New-Item -ItemType Directory -Path $tlsDir -Force | Out-Null
  }
  $certPath = Join-Path $tlsDir 'cert.pem'
  $keyPath = Join-Path $tlsDir 'key.pem'

  $openssl = Find-OpenSslExe
  if ($openssl) {
    $id = [Guid]::NewGuid().ToString('N')
    $cnfPath = Join-Path $tlsDir "openssl-node.$id.cnf"
    $tmpKey = "$keyPath.tmp.$id"
    $tmpCert = "$certPath.tmp.$id"
    $oldKey = "$keyPath.bak.$id"
    $oldCert = "$certPath.bak.$id"
    $certExistedBefore = Test-Path -LiteralPath $certPath
    $keyExistedBefore = Test-Path -LiteralPath $keyPath
    $opensslCertified = $false
    $previousPreference = $ErrorActionPreference
    try {
      $ErrorActionPreference = 'Continue'
      $cnfLines = @(
        '[req]',
        'distinguished_name = req_dn',
        'x509_extensions = v3_ca',
        'prompt = no',
        '',
        '[req_dn]',
        'CN = agy-tavern-node',
        '',
        '[v3_ca]',
        "subjectAltName = IP:$SanIp",
        'basicConstraints = critical,CA:TRUE',
        'keyUsage = critical,digitalSignature,keyEncipherment,keyCertSign'
      )
      $utf8NoBomCnf = New-Object System.Text.UTF8Encoding($false)
      [System.IO.File]::WriteAllText($cnfPath, ($cnfLines -join "`n") + "`n", $utf8NoBomCnf)
      & $openssl ecparam -name prime256v1 -genkey -noout -out $tmpKey 2>$null
      if ($LASTEXITCODE -eq 0) {
        & $openssl req -new -x509 -sha256 -key $tmpKey -out $tmpCert -days 3650 `
          -config $cnfPath 2>$null
        if ($LASTEXITCODE -eq 0) {
          $certItem = Get-Item -LiteralPath $tmpCert -ErrorAction SilentlyContinue
          $keyItem = Get-Item -LiteralPath $tmpKey -ErrorAction SilentlyContinue
          if ($certItem -and $keyItem -and $certItem.Length -gt 0 -and $keyItem.Length -gt 0) {
            $ErrorActionPreference = 'Stop'
            if ($keyExistedBefore) {
              [IO.File]::Replace($tmpKey, $keyPath, $oldKey)
            } else {
              [IO.File]::Move($tmpKey, $keyPath)
            }
            try {
              if ($certExistedBefore) {
                [IO.File]::Replace($tmpCert, $certPath, $oldCert)
              } else {
                [IO.File]::Move($tmpCert, $certPath)
              }
            } catch {
              if ($keyExistedBefore) {
                [IO.File]::Replace($oldKey, $keyPath, $tmpKey)
              } else {
                [IO.File]::Move($keyPath, $tmpKey)
              }
              throw
            }
            $opensslCertified = $true
          }
        }
      }
    } catch {
      if ($keyExistedBefore -or $certExistedBefore) { throw }
    } finally {
      $ErrorActionPreference = $previousPreference
      Remove-Item -LiteralPath $cnfPath, $tmpCert, $tmpKey -Force -ErrorAction SilentlyContinue
      if ($opensslCertified) {
        Remove-Item -LiteralPath $oldKey, $oldCert -Force -ErrorAction SilentlyContinue
      }
    }
    if (-not $opensslCertified -and ($keyExistedBefore -or $certExistedBefore)) {
      throw "$($script:M.node_cert_err) OpenSSL failed. Existing TLS files preserved."
    }
    if ($opensslCertified) {
      Write-Ok (Format-Msg $script:M.node_cert_ok @($certPath))
      return @{ CertPath = $certPath; KeyPath = $keyPath }
    }
  }

  if (-not [Security.Cryptography.ECDsa].GetMethod('ExportPkcs8PrivateKey')) {
    throw "$($script:M.node_cert_err) Use OpenSSL (included with Git for Windows) or PowerShell 7+."
  }
  $cert = $null
  $ecdsa = $null
  try {
    $cert = New-SelfSignedCertificate -Subject 'CN=agy-tavern-node' -CertStoreLocation 'Cert:\CurrentUser\My' `
      -KeyAlgorithm ECDSA_nistP256 -KeyExportPolicy Exportable -HashAlgorithm SHA256 `
      -NotAfter (Get-Date).AddYears(10) `
      -TextExtension @("2.5.29.17={text}ipaddress=$SanIp", "2.5.29.19={text}ca=true", "2.5.29.15={text}digitalSignature,keyEncipherment,keyCertSign")
    if ($cert) {
      $certBytes = $cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert)
      $certB64 = [System.Convert]::ToBase64String($certBytes, [System.Base64FormattingOptions]::InsertLineBreaks)
      $certPem = "-----BEGIN CERTIFICATE-----`n$certB64`n-----END CERTIFICATE-----`n"
      $ecdsa = [System.Security.Cryptography.X509Certificates.ECDsaCertificateExtensions]::GetECDsaPrivateKey($cert)
      $keyBytes = $ecdsa.ExportPkcs8PrivateKey()
      $keyB64 = [System.Convert]::ToBase64String($keyBytes, [System.Base64FormattingOptions]::InsertLineBreaks)
      $keyPem = "-----BEGIN PRIVATE KEY-----`n$keyB64`n-----END PRIVATE KEY-----`n"
      $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
      [System.IO.File]::WriteAllText($certPath, $certPem, $utf8NoBom)
      [System.IO.File]::WriteAllText($keyPath, $keyPem, $utf8NoBom)
      Write-Ok (Format-Msg $script:M.node_cert_ok @($certPath))
      return @{ CertPath = $certPath; KeyPath = $keyPath }
    }
  } catch {
    throw "$($script:M.node_cert_err) $($_.Exception.Message)"
  } finally {
    if ($cert) {
      Remove-Item -LiteralPath ("Cert:\CurrentUser\My\" + $cert.Thumbprint) -Force -ErrorAction SilentlyContinue
    }
    if ($ecdsa) { $ecdsa.Dispose() }
  }

  throw $script:M.node_cert_err
}

function Confirm-NodeOption {
  param([string]$Prompt, [bool]$DefaultYes = $true)
  do {
    $answer = (Read-Host $Prompt).Trim()
  } until ($answer -in @('', 'y', 'yes', 'n', 'no'))
  if (-not $answer) { return $DefaultYes }
  return $answer -in @('y', 'yes')
}

function Get-NodeStartupPath {
  return Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\AgyTavernRemoteNode.cmd'
}

function Get-LegacyNodeStartupPath {
  return Join-Path $env:APPDATA ('Microsoft\Windows\Start Menu\Programs\Startup\AgyTavernRemoteNode.' + 'vbs')
}

function Set-NodeStartup {
  param([string]$CommandLine, [string]$RepoDir, [bool]$Interactive)
  if (-not $Interactive) { return }
  $startup = Get-NodeStartupPath
  $legacy = Get-LegacyNodeStartupPath
  [void](Remove-ManagedLauncher $legacy)
  if (Confirm-NodeOption $script:M.node_boot_prompt) {
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($startup))
    $lines = @(
      '@echo off'
      ('cd /d "{0}"' -f $RepoDir.Replace('%', '%%'))
      ('start "Antigravity Remote Node" /min {0}' -f $CommandLine.Replace('%', '%%'))
    )
    [void](Write-ManagedLauncher $startup $lines)
  } elseif (Test-Path -LiteralPath $startup) {
    [void](Remove-ManagedLauncher $startup)
  }
}

function Stop-RemoteNode {
  param([string]$RepoDir)
  $entry = [regex]::Escape((Join-Path $RepoDir 'dist\remote-node\index.mjs'))
  # Match the entry argument, never an arbitrary substring of another app's command.
  $exe = '^\s*(?:"(?:[^"]*\\)?node(?:\.exe)?"|(?:[^\s"]*\\)?node(?:\.exe)?)\s+'
  $absolute = '(?:"' + $entry + '"|' + $entry + ')(?=\s|$)'
  $legacy = 'dist\\remote-node\\index\.mjs\s+--host\s+[\d.]+\s+--port\s+\d+(?=\s|$)'
  foreach ($proc in (Get-CimInstance Win32_Process -Filter "Name = 'node.exe'")) {
    if ($proc.CommandLine -match ($exe + '(?:' + $absolute + '|' + $legacy + ')')) {
      Stop-Process -Id $proc.ProcessId -Force
    }
  }
}

function Get-NodeDesktopDir {
  return [Environment]::GetFolderPath('Desktop')
}

function Write-NodeLaunchers {
  param([string]$RepoDir, [string]$CommandLine, [string]$NodeDataDir = '')
  $common = @(
    '@echo off'
    'chcp 65001 >nul'
    'setlocal DisableDelayedExpansion'
    ('cd /d "{0}" || exit /b 1' -f $RepoDir.Replace('%', '%%'))
  )
  $launch = $common + @(
    'set "PATH=%LOCALAPPDATA%\agy\bin;%ProgramFiles%\nodejs;%ProgramFiles%\Git\cmd;%PATH%"'
    "echo $($script:M.bat_node_starting)"
    $CommandLine.Replace('%', '%%')
    'if errorlevel 1 pause'
  )
  $stop = $common + @(
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\setup-windows.ps1" -NodeStop -InstallDir "%CD%" -NonInteractive'
    'if errorlevel 1 pause'
  )
  $pairDataArg = ''
  if ($NodeDataDir) {
    $pairDataArg = (' -NodeDataDir "{0}"' -f $NodeDataDir.Replace('%', '%%'))
  }
  $pair = $common + @(
    'set "PATH=%LOCALAPPDATA%\agy\bin;%ProgramFiles%\nodejs;%ProgramFiles%\Git\cmd;%PATH%"'
    ('powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\setup-windows.ps1" -Pair -InstallDir "%CD%"' + $pairDataArg)
    'if errorlevel 1 pause'
  )
  if ($RepoDir -and (Test-Path -LiteralPath $RepoDir -PathType Container)) {
    [void](Write-ManagedLauncher (Join-Path $RepoDir $script:M.bat_name_node) $launch)
    [void](Write-ManagedLauncher (Join-Path $RepoDir $script:M.bat_stop_node) $stop)
    [void](Write-ManagedLauncher (Join-Path $RepoDir $script:M.tt_pair_bat_name) $pair)
  }
}

function Start-RemoteNode {
  param([string]$RepoDir, $Network, [int]$NodePort, [bool]$Interactive)
  try { Stop-RemoteNode -RepoDir $RepoDir } catch {}
  $nodeExe = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
  $entry = Join-Path $RepoDir 'dist\remote-node\index.mjs'
  $arguments = '"{0}" --host {1} --port {2}' -f $entry, $Network.BindHost, $NodePort
  if ($Network.CertPath -and $Network.KeyPath) {
    $arguments += ' --tls-cert "{0}" --tls-key "{1}"' -f $Network.CertPath, $Network.KeyPath
  }
  $nodeDataPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath((Get-NodeDataDir))
  $marker = Join-Path $RepoDir '.agy-node-data-path'
  if ((Test-Path -LiteralPath $marker) -and ((Get-Item -LiteralPath $marker -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Invalid node data marker.'
  }
  if ($env:AGY_REMOTE_NODE_DATA_DIR) { [IO.File]::WriteAllText($marker, $nodeDataPath) }
  $arguments += ' --data-dir "{0}"' -f $nodeDataPath.TrimEnd('\')
  $commandLine = '"{0}" {1}' -f $nodeExe, $arguments
  Write-NodeLaunchers -RepoDir $RepoDir -CommandLine $commandLine -NodeDataDir $nodeDataPath
  Set-NodeStartup -CommandLine $commandLine -RepoDir $RepoDir -Interactive $Interactive
  $tempDir = [IO.Path]::GetTempPath()
  Get-ChildItem -LiteralPath $tempDir -Filter 'agy-node-stderr-*.log' -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^agy-node-stderr-[0-9a-f]{32}\.log$' } |
    Sort-Object LastWriteTimeUtc -Descending | Select-Object -Skip 3 |
    Remove-Item -ErrorAction SilentlyContinue
  $errFile = Join-Path $tempDir ('agy-node-stderr-' + [Guid]::NewGuid().ToString('N') + '.log')
  $child = Start-Process -FilePath $nodeExe -ArgumentList $arguments -WorkingDirectory $RepoDir -WindowStyle Minimized -RedirectStandardError $errFile -PassThru
  if ($child.WaitForExit(1000)) {
    $summary = ''
    if (Test-Path -LiteralPath $errFile -PathType Leaf) {
      try {
        $rawLines = [System.IO.File]::ReadAllLines($errFile, [System.Text.Encoding]::UTF8) | Where-Object { $_.Trim() } | Select-Object -First 5
        $safeLines = foreach ($ln in $rawLines) {
          if ($ln -match '(?i)secret|agy-node://') { '[REDACTED]' } else { $ln.Trim() }
        }
        $summary = ($safeLines -join ' | ').Trim()
      } catch {
      } finally {
        Remove-Item -LiteralPath $errFile -Force -ErrorAction SilentlyContinue
      }
    }
    if ($summary) {
      throw (Format-Msg $script:M.node_failed_detail @($summary))
    }
    throw $script:M.node_failed
  }
  Write-Ok (Format-Msg $script:M.node_started @($NodePort))
}

function Show-NodePair {
  param([string]$Uri, [bool]$Interactive)
  if (-not $uri) { throw $script:M.node_pair_failed }
  Write-Host ''
  Write-Host $uri
  Write-Host ''
  $script:NodePairShown = $true
  if ($Interactive -and [Environment]::UserInteractive -and -not (Get-Variable PSSenderInfo -ValueOnly -ErrorAction SilentlyContinue)) {
    try {
      Set-Clipboard -Value $uri -ErrorAction Stop
      Write-Ok $script:M.node_pair_copy
    } catch {
      # Manual copy remains available.
    }
  }
}

function Wait-NodePairExit {
  do {
    $answer = (Read-Host $script:M.node_pair_wait).Trim()
  } until ($answer -in @('exit', 'quit'))
}

function Get-RunningRemoteNode {
  param([string]$RepoDir)
  $entry = [regex]::Escape((Join-Path $RepoDir 'dist\remote-node\index.mjs'))
  $pattern = '^\s*(?:"(?:[^"]*\\)?node(?:\.exe)?"|(?:[^\s"]*\\)?node(?:\.exe)?)\s+((?:"' + $entry + '"|' + $entry + ')(?:\s+.*)?)$'
  $nodeProcs = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'")
  $byPid = @{}
  foreach ($np in $nodeProcs) {
    if ($np -and $np.ProcessId) { $byPid[[int]$np.ProcessId] = [string]$np.CommandLine }
  }
  foreach ($proc in $nodeProcs) {
    if ($proc.CommandLine -match $pattern) {
      $arguments = $Matches[1]
      if ($arguments -notmatch '--(print-|save-)' -and $arguments -match '\s--port[= ](\d+)(?:\s|$)') {
        $parentId = 0
        if ($proc -is [hashtable] -and $proc.ContainsKey('ParentProcessId')) {
          $parentId = [int]$proc['ParentProcessId']
        } elseif ($proc.PSObject.Properties['ParentProcessId'] -and $null -ne $proc.ParentProcessId) {
          $parentId = [int]$proc.ParentProcessId
        }
        $parentCmd = if ($parentId -gt 0 -and $byPid.ContainsKey($parentId)) { $byPid[$parentId] } else { '' }
        $isCompanion = [bool]($parentCmd -match 'launch-tt\.mjs')
        [pscustomobject]@{ Id = $proc.ProcessId; Created = $proc.CreationDate; Arguments = $arguments; Port = [int]$Matches[1]; IsCompanionOwned = $isCompanion }
      }
    } elseif ($proc.CommandLine -match '\s"?dist\\remote-node\\index\.mjs"?\s+--host') {
      Write-WarnLine 'Relative node entry detected. Verify its installation and restart it manually.'
    }
  }
}

function Get-NodeCertificateValidator {
  param([string]$CertPath)
  $pem = [IO.File]::ReadAllText($CertPath)
  if ($pem -notmatch '(?s)-----BEGIN CERTIFICATE-----(.*?)-----END CERTIFICATE-----') {
    throw 'Invalid node certificate.'
  }
  $pin = $Matches[1] -replace '\s', ''
  # TLS callbacks run on worker threads without a PowerShell runspace.
  if (-not ('AgyNodeCertificate' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Net.Security;
public static class AgyNodeCertificate {
    public static RemoteCertificateValidationCallback Pin(string expected) {
        return (sender, cert, chain, errors) =>
            cert != null && Convert.ToBase64String(cert.GetRawCertData()) == expected;
    }
}
'@
  }
  return [AgyNodeCertificate]::Pin($pin)
}

function Test-UpdatedNodeHealth {
  param($Child, $Previous, [string]$ExpectedCommit, [string]$RepoDir)
  $nodeData = Get-NodeDataDir
  if ($Previous.Arguments -match '--data-dir(?:=|\s+)("[^"]+"|\S+)') {
    $nodeData = $Matches[1].Trim('"')
    if (-not [IO.Path]::IsPathRooted($nodeData)) { $nodeData = Join-Path $RepoDir $nodeData }
  }
  $port = $Previous.Port
  $scheme = 'http'
  if ($Previous.Arguments -match '(?:^|\s)--tls-cert(?:=|\s+)("[^"]+"|\S+)') {
    $certPath = $Matches[1].Trim('"')
    if (-not [IO.Path]::IsPathRooted($certPath)) { $certPath = Join-Path $RepoDir $certPath }
    try { $validator = Get-NodeCertificateValidator $certPath } catch { return $false }
    $scheme = 'https'
  }
  for ($attempt = 0; $attempt -lt 10; $attempt++) {
    if ($Child.WaitForExit(500)) { return $false }
    try {
      $listener = Get-NetTCPConnection -LocalPort $port -State Listen -OwningProcess $Child.Id -ErrorAction Stop | Select-Object -First 1
      if (-not $listener) { continue }
      # Only probe the child's local listener, never the advertised endpoint.
      $address = [ipaddress]$listener.LocalAddress
      if ($address.AddressFamily -ne 'InterNetwork') { continue }
      $probeIp = if ($address.Equals([ipaddress]::Any)) { '127.0.0.1' } else { $address.ToString() }
      $token = $env:AGY_REMOTE_NODE_SECRET
      if (-not $token) {
        $configFile = Join-Path $nodeData ('node-config' + '.json')
        $token = ([IO.File]::ReadAllText($configFile) | ConvertFrom-Json).secret
      }
      if (-not $token) { return $false }
      $request = [Net.HttpWebRequest]::Create("${scheme}://${probeIp}:$port/node/v1/health")
      if ($scheme -eq 'https') { $request.ServerCertificateValidationCallback = $validator }
      $request.Proxy = $null
      $request.AllowAutoRedirect = $false
      $request.Timeout = 2000
      $request.Headers['Authorization'] = 'Bearer ' + $token
      $response = $request.GetResponse()
      try {
        $reader = New-Object IO.StreamReader($response.GetResponseStream())
        $health = $reader.ReadToEnd() | ConvertFrom-Json
        return ($health.ok -and $ExpectedCommit -and $health.commit -eq $ExpectedCommit)
      } finally { $response.Close() }
    } catch { continue }
  }
  return $false
}

function Start-UpdatedNodeProcess {
  param([Diagnostics.ProcessStartInfo]$StartInfo)
  return [Diagnostics.Process]::Start($StartInfo)
}

function Update-RemoteNode {
  param([string]$RepoDir)
  $RepoDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($RepoDir)
  $running = @(Get-RunningRemoteNode $RepoDir)
  if (-not (Test-Path -LiteralPath (Join-Path $RepoDir '.git'))) { throw 'Node update requires a Git checkout.' }
  Repair-KnownLockfileDrift -RepoDir $RepoDir
  & git.exe -C $RepoDir pull --ff-only
  if ($LASTEXITCODE -ne 0) { throw 'Git pull failed. Node update cancelled.' }
  $expected = & git.exe -C $RepoDir rev-parse --short HEAD
  if ($LASTEXITCODE -ne 0) { throw 'Cannot verify the node revision.' }
  Build-RemoteNode -InstallDir $RepoDir
  $manual = 'Node built but restart could not be verified. Check the version in Tavern and restart manually if needed.'
  $unverified = $false
  foreach ($previous in $running) {
    if ($previous.PSObject.Properties['IsCompanionOwned'] -and $previous.IsCompanionOwned) {
      Write-WarnLine $script:M.tt_update_node_running
      continue
    }
    try {
      $current = Get-RunningRemoteNode $RepoDir | Where-Object { $_.Id -eq $previous.Id -and $_.Created -eq $previous.Created }
      if (-not $current) { throw 'Node process changed.' }
      $start = New-Object System.Diagnostics.ProcessStartInfo
      $start.FileName = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
      $start.WorkingDirectory = $RepoDir
      $start.Arguments = $previous.Arguments
      $start.UseShellExecute = $false
      $start.CreateNoWindow = $true
      $old = Get-Process -Id $previous.Id -ErrorAction Stop
      Stop-Process -InputObject $old -Force -ErrorAction Stop
      if (-not $old.WaitForExit(5000)) { throw 'Node stop timed out.' }
      $child = Start-UpdatedNodeProcess $start
      if (-not (Test-UpdatedNodeHealth $child $previous $expected $RepoDir)) {
        $unverified = $true
      }
    } catch { throw $manual }
  }
  if ($unverified) { Write-WarnLine $manual; return }
  Write-Ok $script:M.node_update_ok
}

function Build-RemoteNode {
  param([string]$InstallDir)
  Install-RepoDependencies -RepoDir $InstallDir
  Push-Location -LiteralPath $InstallDir
  try {
    Write-Step $script:M.node_build
    & node.exe scripts/build.mjs --only-remote-node --skip-typecheck
    if ($LASTEXITCODE -ne 0) { throw (Format-Msg $script:M.build_err @($LASTEXITCODE)) }
    $distEntry = Join-Path $InstallDir 'dist\remote-node\index.mjs'
    if (-not (Test-Path -LiteralPath $distEntry -PathType Leaf)) {
      throw (Format-Msg $script:M.node_build_missing @($distEntry))
    }
  } finally {
    Pop-Location
  }
}

function Try-AddNodeFirewallRule {
  param(
    [int]$NodePort,
    [bool]$NonInteractiveFlag = $false,
    [string]$NetMode = 'lan',
    [string]$VpnIp = '',
    [switch]$PassThru
  )
  $ruleName = "AgyTavernRemoteNode-$NodePort"
  $addArgs = @('advfirewall', 'firewall', 'add', 'rule', "name=$ruleName", 'dir=in', 'action=allow', 'protocol=TCP', "localport=$NodePort")
  if ($NetMode -eq 'lan') {
    $addArgs += @('profile=private,domain', 'remoteip=localsubnet')
  } elseif ($NetMode -eq 'vpn') {
    $address = $null
    if ([string]::IsNullOrWhiteSpace($VpnIp) -or -not [ipaddress]::TryParse($VpnIp.Trim(), [ref]$address) -or
        $address.AddressFamily -ne 'InterNetwork' -or $address.Equals([ipaddress]::Any)) {
      throw 'A bound VPN IPv4 address is required for the firewall rule.'
    }
    $addArgs += "localip=$address"
  }
  if (-not (Test-SetupAdministrator)) {
    Write-WarnLine ("To allow inbound connections, run as administrator: netsh.exe " + ($addArgs -join ' '))
    if ($PassThru) { return '' }
    return
  }
  if ($NonInteractiveFlag -or [Console]::IsInputRedirected) {
    if ($PassThru) { return '' }
    return
  }
  if (-not (Confirm-NodeOption (Format-Msg $script:M.node_fw_prompt @($NodePort)))) {
    if ($PassThru) { return '' }
    return
  }
  try {
    & netsh.exe advfirewall firewall delete rule name="$ruleName" 2>$null | Out-Null
    & netsh.exe @addArgs 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
      Write-Ok (Format-Msg $script:M.node_fw_ok @($NodePort))
      if ($PassThru) { return $ruleName }
      return
    }
  } catch {
  }
  Write-WarnLine (Format-Msg $script:M.node_fw_skip @($NodePort))
  if ($PassThru) { return '' }
}

function Resolve-NodeNetworkTopology {
  param(
    [int]$NodePort = 18767,
    [string]$NetMode = 'auto',
    [string]$PublicIp = '',
    [string]$PublicEndpoint = '',
    [bool]$NonInteractiveFlag = $false
  )
  $vpnIp = Get-NodeVpnIp
  $lanIp = Get-NodeLanIp
  $chosen = if ($NetMode) { $NetMode.Trim().ToLowerInvariant() } else { 'auto' }

  if ($chosen -eq 'auto') {
    $rec = if ($vpnIp) { 'vpn' } else { 'lan' }
    if ($NonInteractiveFlag -or [Console]::IsInputRedirected) {
      $chosen = $rec
    } else {
      Write-Host ''
      Write-SafeHost -Text $script:M.node_net_title -Color 'Cyan'
      if ($vpnIp) { Write-Host (Format-Msg $script:M.node_net_vpn_detected @($vpnIp)) }
      if ($lanIp) { Write-Host (Format-Msg $script:M.node_net_lan_detected @($lanIp)) }
      Write-Host $(if ($rec -eq 'vpn') { $script:M.node_net_opt1_rec } else { $script:M.node_net_opt1 })
      Write-Host $(if ($rec -eq 'lan') { $script:M.node_net_opt2_rec } else { $script:M.node_net_opt2 })
      Write-Host $script:M.node_net_opt3
      Write-Host $script:M.node_net_opt4
      $defIdx = if ($rec -eq 'vpn') { '1' } else { '2' }
      $pick = (Read-Host (Format-Msg $script:M.node_net_prompt @($defIdx))).Trim()
      if (-not $pick) { $pick = $defIdx }
      switch ($pick) {
        '1' { $chosen = 'vpn' }
        '2' { $chosen = 'lan' }
        '3' { $chosen = 'public' }
        '4' { $chosen = 'proxy' }
        default { throw (Format-Msg $script:M.node_net_invalid @($pick)) }
      }
    }
  }

  $bindHost = '127.0.0.1'
  $endpoint = ''
  $certPath = ''
  $keyPath = ''

  switch ($chosen) {
    'vpn' {
      if (-not $vpnIp) { throw $script:M.node_vpn_missing }
      $bindHost = $vpnIp
      $endpoint = if ($PublicEndpoint) { $PublicEndpoint } else { "http://${vpnIp}:${NodePort}" }
    }
    'lan' {
      $bindHost = '0.0.0.0'
      $targetLan = if ($lanIp) { $lanIp } else { '127.0.0.1' }
      if (-not $PublicEndpoint -and -not $NonInteractiveFlag -and -not [Console]::IsInputRedirected) {
        $targetLan = Read-NodeLanIp -Detected $lanIp
      }
      $endpoint = if ($PublicEndpoint) { $PublicEndpoint } else { "http://${targetLan}:${NodePort}" }
    }
    'public' {
      $bindHost = '0.0.0.0'
      $pub = Get-NodePublicIp -PresetIp $PublicIp
      if (-not $pub -and -not $NonInteractiveFlag -and -not [Console]::IsInputRedirected) {
        $pub = (Read-Host $script:M.node_pub_ip_prompt).Trim()
      }
      if (-not $pub) { $pub = if ($lanIp) { $lanIp } else { '127.0.0.1' } }
      $tlsInfo = New-NodeSelfSignedCert -SanIp $pub
      $certPath = $tlsInfo.CertPath
      $keyPath = $tlsInfo.KeyPath
      $endpoint = if ($PublicEndpoint) { $PublicEndpoint } else { "https://${pub}:${NodePort}" }
    }
    'proxy' {
      $bindHost = '127.0.0.1'
      $endpoint = if ($PublicEndpoint) { $PublicEndpoint } else { "http://127.0.0.1:${NodePort}" }
    }
    default {
      throw (Format-Msg $script:M.node_net_invalid @($chosen))
    }
  }

  return @{
    NetMode = $chosen
    BindHost = $bindHost
    Endpoint = $endpoint
    CertPath = $certPath
    KeyPath = $keyPath
  }
}

function Save-NodePairMeta {
  param(
    [string]$InstallDir,
    [string]$BindHost = '127.0.0.1',
    [int]$NodePort = 18767,
    [string]$Endpoint = '',
    [string]$NodeName = '',
    [string]$CertPath = '',
    [string]$NodeDataDir = ''
  )
  $entry = Join-Path $InstallDir 'dist\remote-node\index.mjs'
  if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) { return }
  $cliArgs = @($entry, '--save-pair-meta', '--host', $BindHost, '--port', [string]$NodePort)
  if ($NodeDataDir) { $cliArgs += @('--data-dir', $NodeDataDir) }
  if ($Endpoint) { $cliArgs += @('--public-endpoint', $Endpoint) }
  if ($NodeName) { $cliArgs += @('--node-name', $NodeName) }
  if ($CertPath) { $cliArgs += @('--tls-cert', $CertPath) }
  & node.exe @cliArgs *> $null
  if ($LASTEXITCODE -ne 0) {
    throw (Format-Msg $script:M.node_pair_meta_err @($LASTEXITCODE))
  }
}

function Invoke-NodePair {
  param(
    [string]$InstallDir,
    [int]$NodePort = 0,
    [string]$Endpoint = '',
    [string]$NodeName = '',
    [string]$CertPath = '',
    [string]$NodeDataDir = ''
  )
  $entry = Join-Path $InstallDir 'dist\remote-node\index.mjs'
  $cliArgs = @($entry, '--print-pairing')
  if ($NodeDataDir) { $cliArgs += @('--data-dir', $NodeDataDir) }
  if ($NodePort -gt 0) { $cliArgs += @('--port', [string]$NodePort) }
  if ($Endpoint) { $cliArgs += @('--public-endpoint', $Endpoint) }
  if ($NodeName) { $cliArgs += @('--node-name', $NodeName) }
  if ($CertPath) { $cliArgs += @('--tls-cert', $CertPath) }
  $out = & node.exe @cliArgs 2>$null
  if ($LASTEXITCODE -eq 0 -and $out) {
    return ([string]($out | Select-Object -First 1)).Trim()
  }
  return ''
}

function Parse-SetupArgs {
  param([object[]]$RawArgs = @())
  $opts = @{
    RepoUrl = ''
    InstallDir = ''
    Mode = ''
    ClientMode = ''
    StRoot = ''
    TtExe = ''
    TtDataDir = ''
    NodeDataDir = ''
    Port = 0
    Proxy = ''
    NonInteractive = $false
    Help = $false
    Pair = $false
    NodeNetMode = 'auto'
    NodePublicIp = ''
    NodeName = ''
    PublicEndpoint = ''
  }
  $explicitNodeMode = $false
  $actionUpdate = $false
  $actionUninstall = $false
  $i = 0
  while ($i -lt $RawArgs.Count) {
    $tok = [string]$RawArgs[$i]
    switch -Regex ($tok) {
      '^(-h|--help|-Help)$' { $opts.Help = $true; $i++ }
      '^(-NonInteractive|--non-interactive|-y)$' { $opts.NonInteractive = $true; $i++ }
      '^(-SkipAgy|--skip-agy|-WithAgy|--with-agy)$' {
        $requested = if ($tok -match 'skip') { 'remote-only' } else { 'full' }
        if ($opts.ClientMode -and $opts.ClientMode -ne $requested) { throw $script:M.client_conflict }
        $opts.ClientMode = $requested
        $i++
      }
      '^(-Update|--update)$' { $actionUpdate = $true; $opts.Mode = 'update'; $i++ }
      '^(-Uninstall|--uninstall)$' { $actionUninstall = $true; $opts.Mode = 'uninstall'; $i++ }
      '^(-NodeMode|--node-mode)$' { $explicitNodeMode = $true; $opts.Mode = 'node'; $i++ }
      '^(-Pair|--pair)$' { $explicitNodeMode = $true; $opts.Mode = 'node'; $opts.Pair = $true; $i++ }
      '^-NodeStop$' { $opts.Mode = 'node-stop'; $i++ }
      '^(-NodeUpdate|--node-update)$' { $explicitNodeMode = $true; $actionUpdate = $true; $opts.Mode = 'node-update'; $i++ }
      '^(-NodeUninstall|--node-uninstall)$' { $explicitNodeMode = $true; $actionUninstall = $true; $opts.Mode = 'node-uninstall'; $i++ }
      '^(-RepoUrl|--repo)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.RepoUrl = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-InstallDir|--dir)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.InstallDir = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-Mode|--mode)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $modeVal = [string]$RawArgs[$i + 1]
        $modeNorm = $modeVal.Trim().ToLowerInvariant()
        if ($modeNorm -eq 'node') { $explicitNodeMode = $true }
        elseif ($modeNorm -eq 'update') { $actionUpdate = $true }
        elseif ($modeNorm -eq 'uninstall') { $actionUninstall = $true }
        elseif ($modeNorm -eq 'node-update') { $explicitNodeMode = $true; $actionUpdate = $true }
        elseif ($modeNorm -eq 'node-uninstall') { $explicitNodeMode = $true; $actionUninstall = $true }
        $opts.Mode = $modeVal; $i += 2
      }
      '^(-StRoot|--st-root)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.StRoot = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-TtExe|--tt-exe)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.TtExe = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-TtDataDir|--tt-data-dir)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.TtDataDir = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-NodeDataDir|--node-data-dir)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.NodeDataDir = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-Port|--port|-NodePort|--node-port)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $value = [string]$RawArgs[$i + 1]
        $parsedPort = 0
        if ($value -notmatch '\A[0-9]+\z' -or -not [int]::TryParse($value, [ref]$parsedPort) -or $parsedPort -lt 1 -or $parsedPort -gt 65535) {
          throw (Format-Msg $script:M.port_err @($value))
        }
        $opts.Port = $parsedPort; $i += 2
      }
      '^(-Proxy|--proxy)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.Proxy = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-NodeNetMode|--node-net-mode)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.NodeNetMode = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-NodePublicIp|--node-public-ip)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.NodePublicIp = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-NodeName|--node-name)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.NodeName = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-PublicEndpoint|--public-endpoint)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.PublicEndpoint = [string]$RawArgs[$i + 1]; $i += 2
      }
      default { throw "Unknown setup argument '$tok'. Use -Help for supported options." }
    }
  }
  if ($actionUpdate -and $actionUninstall) {
    throw 'Cannot combine -Update and -Uninstall.'
  }
  if ($explicitNodeMode) {
    if ($actionUpdate) { $opts.Mode = 'node-update' }
    elseif ($actionUninstall) { $opts.Mode = 'node-uninstall' }
    elseif ($opts.Pair) { $opts.Mode = 'node' }
  }
  return $opts
}

function Invoke-AgyTavernSetup {
  param([object[]]$RawArgs = @())

  $opts = Parse-SetupArgs -RawArgs $RawArgs
  if ($opts.Help) {
    Write-Host $script:M.help_text
    Write-Host $script:M.client_help
    return
  }

  $RepoUrl = $opts.RepoUrl
  if (-not $RepoUrl) { $RepoUrl = $env:AGY_TAVERN_REPO_URL }
  if (-not $RepoUrl) { $RepoUrl = 'https://github.com/Stalker457/antigravity-tavern-plugin.git' }

  $ExplicitInstallDir = $opts.InstallDir
  if (-not $ExplicitInstallDir) { $ExplicitInstallDir = $env:AGY_TAVERN_INSTALL_DIR }
  if ($ExplicitInstallDir) {
    $ExplicitInstallDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ExplicitInstallDir)
  }
  $DefaultInstallDir = Join-Path $env:USERPROFILE 'antigravity-tavern-plugin'
  $InstallDir = if ($ExplicitInstallDir) { $ExplicitInstallDir } else { $DefaultInstallDir }
  $InstallDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($InstallDir)

  $Mode = $opts.Mode
  if (-not $Mode) { $Mode = $env:AGY_TAVERN_MODE }

  $StRoot = $opts.StRoot
  if (-not $StRoot) { $StRoot = $env:AGY_TAVERN_ST_ROOT }

  $TtExe = $opts.TtExe
  if (-not $TtExe) { $TtExe = $env:AGY_TAVERN_TT_EXE }

  $TtDataDir = $opts.TtDataDir
  if (-not $TtDataDir) { $TtDataDir = $env:AGY_TAVERN_TT_DATA_DIR }

  $Port = [int]$opts.Port
  if ($Port -le 0 -and $env:AGY_TAVERN_PORT -match '^\d+$') {
    $Port = [int]$env:AGY_TAVERN_PORT
  }
  if ($Port -lt 0 -or $Port -gt 65535) {
    throw (Format-Msg $script:M.port_err @($Port))
  }

  $Proxy = $opts.Proxy
  if (-not $Proxy) { $Proxy = $env:AGY_TAVERN_PROXY }

  $NonInteractiveFlag = [bool]$opts.NonInteractive
  if (-not $NonInteractiveFlag -and $env:AGY_TAVERN_NON_INTERACTIVE -eq '1') {
    $NonInteractiveFlag = $true
  }

  if ($Proxy) {
    $env:HTTP_PROXY = $Proxy
    $env:HTTPS_PROXY = $Proxy
    $env:NO_PROXY = 'localhost,127.0.0.1,::1'
    Write-Step (Format-Msg $script:M.proxy_set @($Proxy))
  }

  $resolvedNodeRepo = $InstallDir
  $selectedMode = if ($Mode) { $Mode.Trim().ToLowerInvariant() } else { '' }
  if ($selectedMode -eq 'tt') { $selectedMode = 'tauritavern' }
  if (-not $selectedMode) {
    if ($NonInteractiveFlag) {
      $selectedMode = 'cli'
    } else {
      Write-Host ''
      Write-SafeHost -Text $script:M.menu_title -Color 'Cyan'
      Write-Host $script:M.menu_opt1
      Write-Host $script:M.menu_opt2
      Write-Host $script:M.menu_opt3
      Write-Host $script:M.menu_opt4
      Write-Host $script:M.menu_opt5
      Write-Host $script:M.menu_opt6
      Write-Host ''
      $choice = (Read-Host $script:M.menu_prompt).Trim()
      switch ($choice) {
        ''  { $selectedMode = 'cli' }
        '1' { $selectedMode = 'cli' }
        '2' {
          Write-Host ''
          Write-SafeHost -Text $script:M.ext_type_title -Color 'Cyan'
          Write-Host $script:M.ext_type_opt1
          Write-Host $script:M.ext_type_opt2
          $extType = (Read-Host $script:M.ext_type_prompt).Trim()
          switch ($extType) {
            ''  { $selectedMode = 'external' }
            '1' { $selectedMode = 'external' }
            '2' { $selectedMode = 'tauritavern' }
            default { throw (Format-Msg $script:M.ext_type_invalid @($extType)) }
          }
        }
        '3' { $selectedMode = 'desktop' }
        '4' {
          # A source checkout in the current directory is not a node deployment.
          $resolvedNodeRepo = Resolve-UpdateRepoDir -ExplicitInstallDir $InstallDir
          if ($resolvedNodeRepo -and (Test-Path -LiteralPath (Join-Path $resolvedNodeRepo '.git')) -and
              (Test-ExistingRemoteNode -InstallDir $resolvedNodeRepo)) {
            Write-Host ''
            Write-SafeHost -Text $script:M.node_sub_title -Color 'Cyan'
            Write-Host $script:M.node_sub_1
            Write-Host $script:M.node_sub_2
            Write-Host $script:M.node_sub_3
            Write-Host $script:M.node_sub_4
            $subChoice = (Read-Host $script:M.node_sub_prompt).Trim()
            switch ($subChoice) {
              ''  { $selectedMode = 'node-update' }
              '1' { $selectedMode = 'node-update' }
              '2' { $selectedMode = 'node' }
              '3' { $opts.Pair = $true; $selectedMode = 'node' }
              '4' { $selectedMode = 'node-uninstall' }
              default { throw (Format-Msg $script:M.node_sub_invalid @($subChoice)) }
            }
          } else {
            $selectedMode = 'node'
          }
        }
        '5' { $selectedMode = 'update' }
        '6' { $selectedMode = 'uninstall' }
        default { throw (Format-Msg $script:M.menu_invalid @($choice)) }
      }
      if ($selectedMode -in @('cli', 'external', 'tauritavern')) {
        $opts.ClientMode = Resolve-ClientMode -ExplicitMode $opts.ClientMode -Prompt $true
      }
    }
  }
  if ($selectedMode -notin @('desktop', 'cli', 'external', 'tauritavern', 'update', 'uninstall', 'node', 'node-update', 'node-stop', 'node-uninstall')) {
    throw (Format-Msg $script:M.mode_err @($selectedMode))
  }

  $interactive = -not $NonInteractiveFlag -and -not [Console]::IsInputRedirected -and -not [Console]::IsOutputRedirected
  if ($opts.Pair) {
    $nodePort = if ($Port -gt 0) { $Port } else { 0 }
    $pairDataDir = $opts.NodeDataDir
    if (-not $pairDataDir -and $env:AGY_REMOTE_NODE_DATA_DIR) { $pairDataDir = $env:AGY_REMOTE_NODE_DATA_DIR }
    if (-not $pairDataDir) {
      $ttProf = Read-TtLauncherProfile
      if ($ttProf -and $ttProf.PSObject.Properties['nodeDataDir'] -and [string]$ttProf.nodeDataDir) {
        $pairDataDir = [string]$ttProf.nodeDataDir
      }
    }
    $uri = Invoke-NodePair -InstallDir $InstallDir -NodePort $nodePort -Endpoint $opts.PublicEndpoint -NodeName $opts.NodeName -NodeDataDir $pairDataDir
    Show-NodePair -Uri $uri -Interactive $interactive
    return
  }

  if ($selectedMode -eq 'node-update') {
    Ensure-NodeJs
    Ensure-Git
    if (-not $ExplicitInstallDir -and -not (Test-Path -LiteralPath (Join-Path $resolvedNodeRepo '.git'))) {
      $detectedNodeRepo = Resolve-UpdateRepoDir -ExplicitInstallDir '' -DefaultInstallDir $DefaultInstallDir
      if ($detectedNodeRepo -and (Test-Path -LiteralPath (Join-Path $detectedNodeRepo '.git'))) {
        $resolvedNodeRepo = $detectedNodeRepo
      }
    }
    Update-RemoteNode -RepoDir $resolvedNodeRepo
    return
  }

  if ($selectedMode -in @('node-stop', 'node-uninstall')) {
    if ($selectedMode -eq 'node-uninstall') {
      $preservedPaths = @(Get-PreservedNodePaths $InstallDir)
      if (Test-ContainsPreservedData $InstallDir $preservedPaths) {
        Write-WarnLine "Keeping directory containing node data: $InstallDir"
      }
    }
    Stop-RemoteNode -RepoDir $InstallDir
    if ($selectedMode -eq 'node-stop') { return }
    foreach ($startupFile in @((Get-NodeStartupPath), (Get-LegacyNodeStartupPath))) {
      [void](Remove-ManagedLauncher $startupFile)
    }
    foreach ($dir in @($InstallDir, (Get-NodeDesktopDir))) {
      if (-not $dir) { continue }
      $removeNames = @($script:M.bat_name_node, $script:M.bat_stop_node)
      if (-not (Test-Path -LiteralPath (Join-Path $dir $script:M.tt_bat_name) -PathType Leaf)) {
        $removeNames += $script:M.tt_pair_bat_name
      }
      foreach ($name in $removeNames) {
        $p = Join-Path $dir $name
        [void](Remove-ManagedLauncher $p)
      }
    }
    Write-Ok $script:M.node_uninst_ok
    return
  }

  if ($selectedMode -eq 'node') {
    Write-Step $script:M.node_title
    $nodePort = if ($interactive -and -not $opts.Port) {
      Read-NodePort
    } elseif ($Port -gt 0) {
      $Port
    } else {
      18767
    }
    Ensure-NodeJs
    Ensure-Git
    Ensure-AgyCli | Out-Null

    if ($interactive -and (Confirm-NodeOption -Prompt $script:M.node_login_prompt -DefaultYes $false)) {
      & agy acp --login
    }

    if (Test-Path -LiteralPath (Join-Path $InstallDir '.git')) {
      Write-Step (Format-Msg $script:M.repo_updating @($InstallDir))
      Repair-KnownLockfileDrift -RepoDir $InstallDir
      & git.exe -C $InstallDir pull --ff-only
      if ($LASTEXITCODE -ne 0) { Write-WarnLine $script:M.repo_pull_warn }
    } else {
      Write-Step (Format-Msg $script:M.repo_cloning @($RepoUrl))
      & git.exe clone $RepoUrl $InstallDir
      if ($LASTEXITCODE -ne 0) { throw (Format-Msg $script:M.repo_clone_err @($LASTEXITCODE)) }
    }

    Build-RemoteNode -InstallDir $InstallDir

    $netInfo = Resolve-NodeNetworkTopology -NodePort $nodePort -NetMode $opts.NodeNetMode -PublicIp $opts.NodePublicIp -PublicEndpoint $opts.PublicEndpoint -NonInteractiveFlag $NonInteractiveFlag
    Save-NodePairMeta -InstallDir $InstallDir -BindHost $netInfo.BindHost -NodePort $nodePort -Endpoint $netInfo.Endpoint -NodeName $opts.NodeName -CertPath $netInfo.CertPath
    if ($netInfo.NetMode -in @('vpn', 'lan', 'public')) {
      Try-AddNodeFirewallRule -NodePort $nodePort -NonInteractiveFlag $NonInteractiveFlag -NetMode $netInfo.NetMode -VpnIp $netInfo.BindHost
    }

    Start-RemoteNode -RepoDir $InstallDir -Network $netInfo -NodePort $nodePort -Interactive $interactive
    if ($interactive) {
      $uri = Invoke-NodePair -InstallDir $InstallDir -NodePort $nodePort -Endpoint $netInfo.Endpoint -NodeName $opts.NodeName -CertPath $netInfo.CertPath
      Write-Host ''
      if (-not [Console]::IsOutputRedirected) {
        Write-Host $script:M.node_summary_banner -BackgroundColor DarkCyan -ForegroundColor White
      } else {
        Write-Host ('=== ' + $script:M.node_summary_banner.Trim() + ' ===')
      }
      Write-Ok $script:M.node_pair_ok
      Show-NodePair -Uri $uri -Interactive $interactive
      if ($netInfo.NetMode -eq 'proxy') {
        Write-Host $script:M.node_pair_proxy_hint
      } else {
        Write-Host $script:M.node_pair_hint
      }
    }
    Write-Host $script:M.node_start_bat_hint
    $quotedDir = "'" + $InstallDir.Replace("'", "''") + "'"
    $setup = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File '" + (Join-Path $InstallDir 'scripts\setup-windows.ps1').Replace("'", "''") + "'"
    Write-Host (Format-Msg $script:M.node_commands @($setup, " -InstallDir $quotedDir"))
    Write-Host (Format-Msg $script:M.node_boot_hint @((Get-NodeStartupPath)))
    return
  }

  if ($selectedMode -eq 'update') {
    Invoke-AgyTavernUpdate -ExplicitInstallDir $ExplicitInstallDir -DefaultInstallDir $DefaultInstallDir -ExplicitStRoot $StRoot -ExplicitTtExe $TtExe -NonInteractiveFlag $NonInteractiveFlag -ClientMode $opts.ClientMode
    return
  }

  Write-Step (Format-Msg $script:M.mode_summary @($selectedMode, $InstallDir))

  if ($selectedMode -eq 'uninstall') {
    Invoke-AgyTavernUninstall -InstallDir $InstallDir -ExplicitStRoot $StRoot -NonInteractiveFlag $NonInteractiveFlag
    return
  }

  $resolvedStRoot = ''
  $enableServerPluginsConsent = ''
  $resolvedTtExe = ''
  $ttExtDir = ''
  $ttNodePort = 0
  $ttNetInfo = $null
  if ($selectedMode -eq 'external') {
    $resolvedStRoot = Resolve-ExternalStRoot -ExplicitRoot $StRoot -NonInteractiveFlag $NonInteractiveFlag
    $enableServerPluginsConsent = Confirm-ExternalEnableServerPlugins -StRoot $resolvedStRoot -NonInteractiveFlag $NonInteractiveFlag
  } elseif ($selectedMode -eq 'tauritavern') {
    $ttClientModePreview = Resolve-ClientMode -ExplicitMode $opts.ClientMode
    if ($ttClientModePreview -ne 'remote-only' -or $TtExe -or -not $TtDataDir) {
      $resolvedTtExe = Resolve-TauriTavernExe -ExplicitExe $TtExe -NonInteractiveFlag $NonInteractiveFlag
    }
    $ttExtDir = Get-TtDefaultExtensionDir -ExplicitDataDir $TtDataDir -TtExe $resolvedTtExe
  } else {
    $Port = Resolve-StandalonePort -PresetPort $Port -NonInteractiveFlag $NonInteractiveFlag
  }

  Ensure-NodeJs
  Ensure-Git
  if ($selectedMode -eq 'desktop') {
    if ($opts.ClientMode -eq 'remote-only') { throw $script:M.client_desktop_error }
    Ensure-AgyCli | Out-Null
  } else {
    $clientMode = Resolve-ClientMode -ExplicitMode $opts.ClientMode
    $clientMode = Ensure-ClientAgy $clientMode $interactive
    if ($selectedMode -eq 'tauritavern' -and $clientMode -ne 'remote-only') {
      if (-not $resolvedTtExe) {
        $resolvedTtExe = Resolve-TauriTavernExe -ExplicitExe $TtExe -NonInteractiveFlag $NonInteractiveFlag
        $ttExtDir = Get-TtDefaultExtensionDir -ExplicitDataDir $TtDataDir -TtExe $resolvedTtExe
      }
      $ttNodePort = Resolve-TtNodePort -PresetPort $Port -NonInteractiveFlag $NonInteractiveFlag
      $ttNetInfo = Resolve-TtNetworkAccess -NodePort $ttNodePort -NetMode $opts.NodeNetMode -PublicIp $opts.NodePublicIp -PublicEndpoint $opts.PublicEndpoint -NonInteractiveFlag $NonInteractiveFlag
    }
  }

  if ($selectedMode -eq 'desktop' -and -not (Test-AntigravityDesktopInstalled)) {
    Write-WarnLine $script:M.desktop_missing_1
    Write-WarnLine $script:M.desktop_missing_2
  }

  if (Test-Path -LiteralPath (Join-Path $InstallDir '.git')) {
    if ($selectedMode -in @('desktop', 'cli', 'external')) { Stop-LocalNode -RepoDir $InstallDir }
    Write-Step (Format-Msg $script:M.repo_updating @($InstallDir))
    Repair-KnownLockfileDrift -RepoDir $InstallDir
    & git.exe -C $InstallDir pull --ff-only
    if ($LASTEXITCODE -ne 0) { Write-WarnLine $script:M.repo_pull_warn }
  } else {
    Write-Step (Format-Msg $script:M.repo_cloning @($RepoUrl))
    & git.exe clone $RepoUrl $InstallDir
    if ($LASTEXITCODE -ne 0) {
      throw (Format-Msg $script:M.repo_clone_err @($LASTEXITCODE))
    }
  }

  Install-RepoDependencies -RepoDir $InstallDir
  Push-Location -LiteralPath $InstallDir
  try {
    if ($selectedMode -eq 'desktop') {
      Write-Step $script:M.deploy_running
      & npm.cmd run deploy
      if ($LASTEXITCODE -ne 0) {
        throw (Format-Msg $script:M.deploy_err @($LASTEXITCODE))
      }
      $batName = $script:M.bat_name_desktop
    } elseif ($selectedMode -eq 'cli') {
      Write-Step $script:M.build_running
      & npm.cmd run build
      if ($LASTEXITCODE -ne 0) {
        throw (Format-Msg $script:M.build_err @($LASTEXITCODE))
      }
      & node.exe dist\launcher\index.mjs --install-only
      if ($LASTEXITCODE -ne 0) {
        throw (Format-Msg $script:M.st_install_err @($LASTEXITCODE))
      }
      $batName = $script:M.bat_name_cli
    } elseif ($selectedMode -eq 'tauritavern') {
      Write-Step $script:M.build_only_running
      & npm.cmd run build
      if ($LASTEXITCODE -ne 0) {
        throw (Format-Msg $script:M.build_err @($LASTEXITCODE))
      }
      Install-TtExtensionAssets -RepoDir $InstallDir -TargetExtDir $ttExtDir
      if ($clientMode -eq 'remote-only') {
        Save-TtLauncherProfile -TtExe $resolvedTtExe -TtExtDir $ttExtDir -RepoDir $InstallDir -ClientMode $clientMode
      } else {
        $ttNodeDataRaw = if ($opts.NodeDataDir) { $opts.NodeDataDir } else { (Get-NodeDataDir) }
        $ttNodeDataDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ttNodeDataRaw)
        $dataMarker = Join-Path $InstallDir '.agy-node-data-path'
        if (-not (Test-Path -LiteralPath $dataMarker) -or -not ((Get-Item -LiteralPath $dataMarker -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
          [IO.File]::WriteAllText($dataMarker, $ttNodeDataDir, (New-Object Text.UTF8Encoding($false)))
        }
        Save-NodePairMeta -InstallDir $InstallDir -BindHost $ttNetInfo.BindHost -NodePort $ttNodePort -Endpoint $ttNetInfo.Endpoint -NodeName $opts.NodeName -CertPath $ttNetInfo.CertPath -NodeDataDir $ttNodeDataDir
        $ttFwRule = ''
        if ($ttNetInfo.NetMode -eq 'lan') {
          $ttFwRule = Try-AddNodeFirewallRule -NodePort $ttNodePort -NonInteractiveFlag $NonInteractiveFlag -NetMode 'lan' -PassThru
        }
        Save-TtLauncherProfile -TtExe $resolvedTtExe -TtExtDir $ttExtDir -RepoDir $InstallDir -BindHost $ttNetInfo.BindHost -NodePort $ttNodePort -NodeDataDir $ttNodeDataDir -Endpoint $ttNetInfo.Endpoint -NetMode $ttNetInfo.NetMode -FirewallRule $ttFwRule
        $ttAppDir = Split-Path -Parent $resolvedTtExe
        Write-TtCompanionLauncher -RepoDir $InstallDir -TargetDir $ttAppDir -NodeDataDir $ttNodeDataDir
      }
      $batName = ''
    } else {
      Write-Step $script:M.build_only_running
      & npm.cmd run build
      if ($LASTEXITCODE -ne 0) {
        throw (Format-Msg $script:M.build_err @($LASTEXITCODE))
      }
      Write-Step (Format-Msg $script:M.ext_exporting @($resolvedStRoot))
      & node.exe scripts\export-st-bundle.mjs --st-root $resolvedStRoot --quiet
      if ($LASTEXITCODE -ne 0) {
        throw (Format-Msg $script:M.ext_export_err @($LASTEXITCODE))
      }
      Record-ExternalStRoot -StRoot $resolvedStRoot
      Ensure-ExternalEnableServerPlugins -StRoot $resolvedStRoot -NonInteractiveFlag $NonInteractiveFlag -Consent $enableServerPluginsConsent
      $batName = ''
    }

    if ($selectedMode -in @('desktop', 'cli', 'external')) { Write-LocalNodeLaunchers -RepoDir $InstallDir }
    if ($batName) {
      $repoBat = Join-Path $InstallDir $batName
      if (Write-LauncherBat -TargetPath $repoBat -RepoDir $InstallDir -CustomPort $Port) {
        Write-Ok (Format-Msg $script:M.bat_repo_ok @($repoBat))
      }

      $managedStDir = Join-Path (Get-ManagedPluginDataDir) 'sillytavern'
      if (-not (Test-Path -LiteralPath $managedStDir -PathType Container)) {
        $managedStDir = Get-ManagedPluginDataDir
      }
      if ($managedStDir -and (Test-Path -LiteralPath $managedStDir -PathType Container)) {
        $stBat = Join-Path $managedStDir $batName
        if (Write-LauncherBat -TargetPath $stBat -RepoDir $InstallDir -CustomPort $Port) {
          Write-Ok (Format-Msg $script:M.bat_st_ok @($stBat))
        }
      }
    }
  } finally {
    Pop-Location
  }

  if ($selectedMode -ne 'desktop') { Save-InstallProfile $clientMode }
  if ($selectedMode -eq 'external') {
    Prompt-ExternalStRestartIfRunning -StRoot $resolvedStRoot -NonInteractiveFlag $NonInteractiveFlag | Out-Null
  }
  Write-Host ''
  Write-Ok $script:M.done_banner
  $displayPort = if ($Port -gt 0) { $Port } else { 18765 }
  if ($selectedMode -eq 'desktop') {
    Write-Ok (Format-Msg $script:M.done_url @($displayPort))
    Write-Host $script:M.done_desktop_1
    Write-Host $script:M.done_desktop_2
    Write-Host $script:M.done_common_2
    Write-Host $script:M.done_common_3
    Write-ManagedPathsSummary -RepoDir $InstallDir
  } elseif ($selectedMode -eq 'cli') {
    Write-Ok (Format-Msg $script:M.done_url @($displayPort))
    Write-Host $script:M.done_cli_1
    if ($clientMode -eq 'remote-only') {
      Write-Host $script:M.client_pair
    } else {
      Write-Host $script:M.done_common_2
      Write-Host $script:M.done_common_3
    }
    Write-ManagedPathsSummary -RepoDir $InstallDir
  } elseif ($selectedMode -eq 'tauritavern') {
    if ($clientMode -eq 'remote-only') {
      Write-Host $script:M.client_pair
      return
    }
    Write-Ok (Format-Msg $script:M.tt_done_endpoint @($ttNetInfo.Endpoint, $ttNodePort))
    Write-Host $script:M.tt_done_1
    Write-Host $script:M.tt_done_2
    Write-Host $script:M.tt_done_3
    if ($interactive) {
      $ttPairUri = Invoke-NodePair -InstallDir $InstallDir -NodePort $ttNodePort -Endpoint $ttNetInfo.Endpoint -NodeName $opts.NodeName -CertPath $ttNetInfo.CertPath -NodeDataDir $ttNodeDataDir
      if ($ttPairUri) {
        Write-Ok $script:M.node_pair_ok
        Show-NodePair -Uri $ttPairUri -Interactive $interactive
      } else {
        Write-WarnLine $script:M.tt_pair_retry_hint
      }
    } else {
      Write-Step $script:M.tt_pair_noninteractive
    }
  } else {
    $srvTarget = Join-Path $resolvedStRoot 'plugins\agy-tavern-bridge\index.mjs'
    $extPort = Get-ExternalStPort -StRoot $resolvedStRoot
    Write-Ok (Format-Msg $script:M.done_ext_url @($extPort))
    Write-Host (Format-Msg $script:M.done_ext_1 @($resolvedStRoot))
    Write-Host (Format-Msg $script:M.done_ext_2 @($srvTarget))
    if ($clientMode -eq 'remote-only') {
      Write-Host $script:M.client_pair
    } else {
      Write-Host $script:M.done_ext_4
    }
  }
}

if ($env:AGY_TAVERN_SETUP_LOAD_ONLY -ne '1') {
  try {
    $entryOpts = Parse-SetupArgs -RawArgs $args
  } catch {
    Write-SafeHost -Text ("[agy-setup] " + $_.Exception.Message) -Color 'Red'
    exit 1
  }
  $entryNonInteractive = [bool]$entryOpts.NonInteractive -or ($env:AGY_TAVERN_NON_INTERACTIVE -eq '1')
  $script:NodePairShown = $false
  $entryFailed = $false
  try {
    Invoke-AgyTavernSetup -RawArgs $args
  } catch {
    $entryFailed = $true
    Write-SafeHost -Text ("[agy-setup] " + $_.Exception.Message) -Color 'Red'
  } finally {
    if ($script:NodePairShown) {
      if (-not $entryNonInteractive -and -not [Console]::IsInputRedirected -and -not [Console]::IsOutputRedirected) {
        Wait-NodePairExit
      }
    } elseif (-not $entryOpts.Help) {
      Wait-ForExitConfirm -NonInteractiveFlag $entryNonInteractive
    }
  }
  if ($entryFailed) {
    exit 1
  }
}
