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
  'eyJ3YXJuX3ByZWZpeCI6Ilvmj5DnpLpdIiwibm9kZV9vayI6IuW3suajgOa1i+WIsCBOb2RlLmpz' +
  'IHZ7MH3vvIjmu6HotrMgPj0gMjAg6KaB5rGC77yJIiwibm9kZV9pbnN0YWxsaW5nIjoi5pyq5qOA' +
  '5rWL5YiwIE5vZGUuanMgPj0gMjDvvIzmraPlnKjkuIvovb3lronoo4XlrpjmlrnmnIDmlrAgTFRT' +
  '77yIeDY077yJLi4uIiwibm9kZV9wYXJzZV9lcnIiOiLml6Dms5Xku44gbm9kZWpzLm9yZyDop6Pm' +
  'npDmnIDmlrAgTFRTIOeJiOacrO+8jOivt+ajgOafpee9kee7nOaIluS7o+eQhuiuvue9ruOAgiIs' +
  'Im5vZGVfZG93bmxvYWRpbmciOiLmraPlnKjkuIvovb0gTm9kZS5qcyB7MH0gLi4uIiwibm9kZV9t' +
  'c2lfcnVubmluZyI6Iuato+WcqOmdmem7mOWuieijhSBOb2RlLmpzIHswfSAuLi4iLCJub2RlX21z' +
  'aV9lcnIiOiJOb2RlLmpzIOWuieijheWksei0pe+8iG1zaWV4ZWMgZXhpdD17MH3vvInjgIIiLCJu' +
  'b2RlX2FmdGVyX2VyciI6Ik5vZGUuanMg5a6J6KOF5a6M5oiQ5L2G5b2T5YmN6L+b56iL5pyq6K+G' +
  '5Yir5YiwID49IDIw77yI5a6e5rWLIHZ7MH3vvInvvIzor7fph43lvIAgUG93ZXJTaGVsbCDlkI7p' +
  'h43or5XjgIIiLCJub2RlX2RvbmUiOiJOb2RlLmpzIHswfSDlronoo4XmiJDlip8iLCJnaXRfb2si' +
  'OiLlt7Lmo4DmtYvliLAgezB9IiwiZ2l0X2ZldGNoaW5nIjoi5pyq5qOA5rWL5YiwIEdpdO+8jOat' +
  'o+WcqOiOt+WPliBHaXQgZm9yIFdpbmRvd3Mg5pyA5pawIDY0IOS9jeWuieijheWMhS4uLiIsImdp' +
  'dF9wYXJzZV9lcnIiOiLml6Dms5Xop6PmnpAgR2l0IGZvciBXaW5kb3dzIOS4i+i9veWcsOWdgO+8' +
  'jOivt+ajgOafpee9kee7nOaIluaJi+WKqOWuieijhSBHaXTvvJpodHRwczovL2dpdC1zY20uY29t' +
  'L2Rvd25sb2FkL3dpbiIsImdpdF9kb3dubG9hZGluZyI6Iuato+WcqOS4i+i9vSB7MH0gLi4uIiwi' +
  'Z2l0X2luc3RhbGxpbmciOiLmraPlnKjpnZnpu5jlronoo4UgR2l0IGZvciBXaW5kb3dzIC4uLiIs' +
  'ImdpdF9lcnIiOiJHaXQg5a6J6KOF5aSx6LSl77yIZXhpdD17MH3vvInjgIIiLCJnaXRfYWZ0ZXJf' +
  'ZXJyIjoiR2l0IOWuieijheWujOaIkOS9huacquWcqCBQQVRIIOS4reajgOa1i+WIsCBnaXQuZXhl' +
  '77yM6K+36YeN5byAIFBvd2VyU2hlbGwg5ZCO6YeN6K+V44CCIiwiZ2l0X2RvbmUiOiJHaXQgZm9y' +
  'IFdpbmRvd3Mg5a6J6KOF5oiQ5YqfIiwiYWd5X29rIjoi5bey5qOA5rWL5YiwIEFudGlncmF2aXR5' +
  'IENMSe+8mnswfSIsImFneV9pbnN0YWxsaW5nIjoi5pyq5qOA5rWL5Yiw54us56uLIEFudGlncmF2' +
  'aXR5IENMSe+8jOato+WcqOWuieijheWumOaWuSBDTEkuLi4iLCJhZ3lfYWZ0ZXJfZXJyIjoiQW50' +
  'aWdyYXZpdHkgQ0xJIOWuieijheWQjuS7jeacquaJvuWIsCBhZ3kuZXhl77yM6K+36YeN5byAIFBv' +
  'd2VyU2hlbGwg5ZCO6aqM6K+BIGFneSAtLXZlcnNpb27jgIIiLCJhZ3lfZG9uZSI6IkFudGlncmF2' +
  'aXR5IENMSSDlronoo4XmiJDlip/vvJp7MH0iLCJiYXRfc3RhcnRpbmciOiJbQW50aWdyYXZpdHkg' +
  'VGF2ZXJuXSDmraPlnKjlkK/liqjml6DlpLQgQUNQIOmFkummhuacjeWKoe+8jOivt+S/neaMgeac' +
  'rOeql+WPo+W8gOWQry4uLiIsImJhdF9zdGFuZGFsb25lX3N0YXJ0aW5nIjoiW1NpbGx5VGF2ZXJu' +
  'XSDmraPlnKjlkK/liqjnuq/lrpjmlrnphZLppobvvIjkuI3lkKsgQW50aWdyYXZpdHkg5o+S5Lu2' +
  '77yJ77yM6K+35L+d5oyB5pys56qX5Y+j5byA5ZCvLi4uIiwiYmF0X2ZhaWxlZCI6IltBbnRpZ3Jh' +
  'dml0eSBUYXZlcm5dIOacjeWKoeW8guW4uOmAgOWHuu+8jOivt+afpeeci+S4iuaWueaKpemUmeS/' +
  'oeaBr+OAgiIsInBvcnRfZXJyIjoi56uv5Y+j5Y+C5pWw6Z2e5rOV77yaezB977yI5pyJ5pWI6IyD' +
  '5Zu0IDEuLjY1NTM177yJ44CCIiwicG9ydF9wcm9tcHQiOiLor7fovpPlhaXphZLppobnq6/lj6Pl' +
  'j7cgWzEwMjQtNjU1MzXvvIznm7TmjqXlm57ovabpmo/mnLrliIbphY3pq5jkvY3nq6/lj6NdIiwi' +
  'cG9ydF9jb25mbGljdCI6Iuerr+WPoyB7MH0g5bey6KKr5Y2g55So77yM6K+35pu05o2i5YW25LuW' +
  '56uv5Y+j5Y+344CCIiwicHJveHlfc2V0Ijoi5bey6YWN572u6L+b56iL5Luj55CG77yaezB9Iiwi' +
  'bWVudV90aXRsZSI6Ij09PT09PT09PT09PT09PT0gQW50aWdyYXZpdHkgVGF2ZXJuIFBsdWdpbiBX' +
  'aW5kb3dzIOS4gOmUruWuieijhSA9PT09PT09PT09PT09PT09IiwibWVudV9vcHQxIjoiICAxKSBB' +
  'bnRpZ3Jhdml0eSBDTEkrU2lsbHlUYXZlcm7ni6znq4vlronoo4XvvIjmjqjojZDvvIkiLCJtZW51' +
  'X29wdDIiOiIgIDIpIOaOpeWFpeeOsOaciVNpbGx5VGF2ZXJuIiwibWVudV9vcHQzIjoiICAzKSDm' +
  's6jlhozkuLogQW50aWdyYXZpdHkg5YaF572u5o+S5Lu277yI5YaF5bWM5Zyo5qGM6Z2i56uv5YaF' +
  '5L2/55So77yJIiwibWVudV9vcHQ0IjoiICA0KSDpg6jnvbLkuLrov5znq6/ov5DooYzoioLngrnv' +
  'vIjkuI3oo4XphZLppobvvIkiLCJtZW51X3Byb21wdCI6Iuivt+mAieaLqeaTjeS9nCBbMS8yLzMv' +
  'NC81LzbvvIzpu5jorqQgMV0iLCJtZW51X2ludmFsaWQiOiLml6DmlYjpgInmi6nvvJp7MH3vvIjo' +
  'r7fovpPlhaUgMeOAgTLjgIEz44CBNOOAgTUg5oiWIDbvvInjgIIiLCJtb2RlX2VyciI6IuS4jeaU' +
  'r+aMgeeahOaooeW8j++8mnswfe+8iOS7heaUr+aMgSBkZXNrdG9wIC8gY2xpIC8gZXh0ZXJuYWwg' +
  'LyB1cGRhdGUgLyB1bmluc3RhbGwgLyBub2Rl77yJ44CCIiwibW9kZV9zdW1tYXJ5Ijoi5omn6KGM' +
  '5qih5byP77yaezB9IHwg5o+S5Lu255uu5b2V77yaezF9IiwiZGVza3RvcF9taXNzaW5nXzEiOiLm' +
  'nKrmo4DmtYvliLDmnKzlnLDlt7Llronoo4UgQW50aWdyYXZpdHkg5qGM6Z2i56uv77yIaHR0cHM6' +
  'Ly9hbnRpZ3Jhdml0eS5nb29nbGUvZG93bmxvYWTvvInjgIIiLCJkZXNrdG9wX21pc3NpbmdfMiI6' +
  'IuiEmuacrOWwhue7p+e7reWujOaIkOaPkuS7tumDqOe9su+8jOWQjue7reWuieijheW5tuaJk+W8' +
  'gCBBbnRpZ3Jhdml0eSDmoYzpnaLnq6/ljbPlj6/nm7TmjqXkvb/nlKjjgIIiLCJyZXBvX3VwZGF0' +
  'aW5nIjoi5qOA5rWL5Yiw5bey5pyJ5LuT5bqT55uu5b2V77yM5q2j5Zyo5bCd6K+V5pu05paw77ya' +
  'ezB9IiwicmVwb19wdWxsX3dhcm4iOiJnaXQgcHVsbCDmnKrog73lv6vov5vmm7TmlrDvvIzlsIbl' +
  'n7rkuo7lvZPliY3mnKzlnLDku6PnoIHnu6fnu63mnoTlu7rpg6jnvbLjgIIiLCJyZXBvX2Nsb25p' +
  'bmciOiLmraPlnKjlhYvpmobku5PlupPvvJp7MH0iLCJyZXBvX2Nsb25lX2VyciI6ImdpdCBjbG9u' +
  'ZSDlpLHotKXvvIhleGl0PXswfe+8ieOAgiIsIm5wbV9pbnN0YWxsaW5nIjoi5q2j5Zyo5a6J6KOF' +
  '5L6d6LWWLi4uIiwibnBtX2luc3RhbGxfZXJyIjoibnBtLmNtZCBpbnN0YWxsIOWksei0pe+8iGV4' +
  'aXQ9ezB977yJ44CCIiwiZGVwbG95X3J1bm5pbmciOiLmraPlnKjmiafooYzmoYzpnaLnq6/kuIDp' +
  'lK7mnoTlu7rjgIHpg6jnvbLmj5Lku7bkuI7pooToo4Xni6znq4sgU2lsbHlUYXZlcm4uLi4iLCJk' +
  'ZXBsb3lfZXJyIjoibnBtLmNtZCBydW4gZGVwbG95IOWksei0pe+8iGV4aXQ9ezB977yJ44CCIiwi' +
  'YnVpbGRfcnVubmluZyI6Iuato+WcqOe8luivkeaPkuS7tuW5tumihOijheeLrOeriyBTaWxseVRh' +
  'dmVybi4uLiIsImJ1aWxkX29ubHlfcnVubmluZyI6Iuato+WcqOe8luivkeaPkuS7tuS6p+eJqS4u' +
  'LiIsImJ1aWxkX2VyciI6Im5wbS5jbWQgcnVuIGJ1aWxkIOWksei0pe+8iGV4aXQ9ezB977yJ44CC' +
  'Iiwic3RfaW5zdGFsbF9lcnIiOiLpooToo4UgU2lsbHlUYXZlcm4g5aSx6LSl77yIZXhpdD17MH3v' +
  'vInjgIIiLCJiYXRfbmFtZV9kZXNrdG9wIjoi5ZCv5Yqo6YWS6aaGLea1j+iniOWZqOaooeW8jy5i' +
  'YXQiLCJiYXRfbmFtZV9jbGkiOiLlkK/liqjphZLppoYuYmF0IiwiYmF0X3JlcG9fb2siOiLlt7Ln' +
  'lJ/miJDlv6vmjbflkK/liqjohJrmnKzvvJp7MH0iLCJiYXRfZGVza3RvcF9vayI6IuW3suWcqOah' +
  'jOmdoueUn+aIkOW/q+aNt+aWueW8j++8mnswfSIsImV4dF9zY2FubmluZyI6Iuato+WcqOaJq+aP' +
  'j+acrOacuuW3suacieeahCBTaWxseVRhdmVybiDnm67lvZUuLi4iLCJleHRfZm91bmRfdGl0bGUi' +
  'OiLmo4DmtYvliLDku6XkuIvlt7LmnIkgU2lsbHlUYXZlcm4g55uu5b2V77yaIiwiZXh0X2ZvdW5k' +
  'X21hbnVhbCI6IiAgMCkg5omL5Yqo6L6T5YWl5YW25LuW6YWS6aaG5qC555uu5b2VIiwiZXh0X2No' +
  'b29zZV9wcm9tcHQiOiLor7fpgInmi6nopoHmjqXlhaXnmoTphZLppobnvJblj7cgW+m7mOiupCAx' +
  'XSIsImV4dF9jaG9vc2VfaW52YWxpZCI6Iumdnuazlee8luWPt++8mnswfeOAgiIsImV4dF9pbnB1' +
  'dF9wcm9tcHQiOiLor7fovpPlhaXvvIjmiJbnm7TmjqXmi5blhaXvvInnjrDmnIkgU2lsbHlUYXZl' +
  'cm4g5qC555uu5b2V6Lev5b6EIiwiZXh0X25vdF9mb3VuZF9hdXRvIjoi5pyq6Ieq5Yqo5o6i5rWL' +
  '5Yiw546w5pyJIFNpbGx5VGF2ZXJuIOebruW9leOAgiIsImV4dF9ub25faW50ZXJhY3RpdmVfbmVl' +
  'ZCI6IumdnuS6pOS6kiBleHRlcm5hbCDmqKHlvI/pnIDmjIflrpogLVN0Um9vdCA8546w5pyJ6YWS' +
  '6aaG5qC555uu5b2VPu+8iOacquiHquWKqOWumuS9jeWIsOWUr+S4gOmFkummhu+8ieOAgiIsImV4' +
  'dF9hdXRvX3BpY2tlZCI6IuW3suiHquWKqOWumuS9jeWIsOWUr+S4gOeOsOaciemFkummhu+8mnsw' +
  'fSIsImV4dF9kaXJfbWlzc2luZyI6IuaMh+WumueahOmFkummhuebruW9leS4jeWtmOWcqO+8mnsw' +
  'fSIsImV4dF9kaXJfd2FybiI6IuivpeebruW9leacquajgOa1i+WIsOWFuOWeiyBTaWxseVRhdmVy' +
  'biDmoIfor4bvvIhwYWNrYWdlLmpzb24gLyBzZXJ2ZXIuanPvvInvvIzlsIbnu6fnu63lsJ3or5Xm' +
  'jInmoIflh4bnm67lvZXnu5PmnoTms6jlhaXmj5Lku7bvvJp7MH0iLCJleHRfZXhwb3J0aW5nIjoi' +
  '5q2j5Zyo5ZCR546w5pyJ6YWS6aaG5rOo5YWl5o+S5Lu277yaezB9IiwiZXh0X2V4cG9ydF9lcnIi' +
  'OiLlr7zlh7rmj5Lku7bliLDnjrDmnInphZLppoblpLHotKXvvIhleGl0PXswfe+8ieOAgiIsImV4' +
  'dF9jZmdfb2siOiLlt7Lmo4DmtYvliLDnjrDmnInphZLppoYgY29uZmlnLnlhbWwg5bey5byA5ZCv' +
  'IGVuYWJsZVNlcnZlclBsdWdpbnM6IHRydWXjgIIiLCJleHRfY2ZnX21pc3NpbmciOiLmnKrlnKjn' +
  'jrDmnInphZLppobnm67lvZXmib7liLAgY29uZmlnLnlhbWzvvIzor7flvIDlkK8gZW5hYmxlU2Vy' +
  'dmVyUGx1Z2luczogdHJ1ZSDlkI7ph43lkK/phZLppobjgIIiLCJleHRfY2ZnX25lZWRfcHJvbXB0' +
  'Ijoi5qOA5rWL5Yiw546w5pyJ6YWS6aaGIGNvbmZpZy55YW1sIOacquW8gOWQryBlbmFibGVTZXJ2' +
  'ZXJQbHVnaW5zOiB0cnVl77yM5piv5ZCm6Ieq5Yqo5aSH5Lu95Li6IGNvbmZpZy55YW1sLmFneS1i' +
  'YWsg5bm25byA5ZCv77yfW1kvbl0iLCJleHRfY2ZnX3VwZGF0ZWQiOiLlt7LlpIfku73ljp/phY3n' +
  'va7oh7MgezB977yM5bm25byA5ZCvIGVuYWJsZVNlcnZlclBsdWdpbnM6IHRydWXjgIIiLCJleHRf' +
  'Y2ZnX3NraXBwZWQiOiLlt7Lkv53mjIEgY29uZmlnLnlhbWwg5Y6f5qC35LiN5Y+Y77yM6K+35omL' +
  '5Yqo5byA5ZCvIGVuYWJsZVNlcnZlclBsdWdpbnM6IHRydWUg5ZCO6YeN5ZCv6YWS6aaG44CCIiwi' +
  'ZXh0X2NmZ19ub25pbnRlcmFjdGl2ZSI6IuajgOa1i+WIsCBjb25maWcueWFtbCDmnKrlvIDlkK8g' +
  'ZW5hYmxlU2VydmVyUGx1Z2luczogdHJ1Ze+8jOivt+aJi+WKqOaUueS4uiB0cnVlIOWQjumHjeWQ' +
  'r+mFkummhuOAgiIsInBhdGhzX3RpdGxlIjoi5a6J6KOF5L2N572u5rGH5oC777yaIiwicGF0aF9y' +
  'ZXBvIjoiICDmj5Lku7bnm67lvZXvvJogICAgICB7MH0iLCJwYXRoX3N0X2FwcCI6IiAg54us56uL' +
  '6YWS6aaG56iL5bqP77yaICB7MH0iLCJwYXRoX3N0X2RhdGEiOiIgIOeLrOeri+mFkummhuaVsOaN' +
  'ru+8miAgezB9IiwiZG9uZV9iYW5uZXIiOiI9PT09PT09PT09PT09PT09IOWuieijheS4jumDqOe9' +
  'suWujOaIkCA9PT09PT09PT09PT09PT09IiwiZG9uZV91cmwiOiLphZLppoborr/pl67lnLDlnYDv' +
  'vJpodHRwOi8vMTI3LjAuMC4xOnswfS8iLCJkb25lX2V4dF91cmwiOiLphZLppoborr/pl67lnLDl' +
  'nYDvvJpodHRwOi8vMTI3LjAuMC4xOnswfS/vvIjph43lkK/njrDmnIkgU2lsbHlUYXZlcm4g5ZCO' +
  '5omT5byA77yJIiwiZG9uZV9kZXNrdG9wXzEiOiIxLiDmiZPlvIAgQW50aWdyYXZpdHkg5qGM6Z2i' +
  '56uv5bm25ZCv55So5o+S5Lu277yM5Zyo5L6n6L65IEF1eCBQYW5lIOaJk+W8gCBTaWxseVRhdmVy' +
  'bu+8myIsImRvbmVfZGVza3RvcF8yIjoiICAg5oiW6ICF55u05o6l5Y+M5Ye75qGM6Z2i55qE44CM' +
  '5ZCv5Yqo6YWS6aaGLea1j+iniOWZqOaooeW8jy5iYXTjgI3lnKjmtY/op4jlmajkuK3kvb/nlKjj' +
  'gIIiLCJkb25lX2NsaV8xIjoiMS4g55u05o6l5Y+M5Ye75qGM6Z2i55qE44CM5ZCv5Yqo6YWS6aaG' +
  'LmJhdOOAje+8jOeUqOa1j+iniOWZqOaJk+W8gOS4iuaWuemFkummhuWcsOWdgOOAgiIsImRvbmVf' +
  'ZXh0XzEiOiIxLiDlt7LlsIbmj5Lku7bms6jlhaXliLDkvaDnmoTnjrDmnInphZLppobvvJp7MH0i' +
  'LCJkb25lX2V4dF8yIjoiICAgLSDmnI3liqHnq6/mj5Lku7bvvJp7MH0iLCJkb25lX2V4dF8zIjoi' +
  'ICAgLSDliY3nq6/mianlsZXvvJogIHswfSIsImRvbmVfZXh0XzQiOiIyLiDor7fph43lkK/kvaDn' +
  'moTnjrDmnIkgU2lsbHlUYXZlcm7vvIzmiZPlvIDpobXpnaLlkI7ov5vlhaXmj5Lku7bmjqfliLbk' +
  'uK3lv4Pngrnlh7vjgIznvZHpobXnmbvlvZXjgI3lrozmiJDkuKrkurogR29vZ2xlIOi0puWPt+aO' +
  'iOadg+WNs+WPr+W8gOiBiu+8gSIsImRvbmVfY29tbW9uXzIiOiIyLiDmj5Lku7blt7Loh6rliqjl' +
  'vIDlkK/pu5jorqQgQUNQIOaooeW8j+W5tuiHquWKqOi/nuaOpSBBUEkg56uv54K544CCIiwiZG9u' +
  'ZV9jb21tb25fMyI6IjMuIOmmluasoeS9v+eUqOWPqumcgOWcqOmFkummhuaPkuS7tuaOp+WItuS4' +
  'reW/g+eCueWHu+OAjOe9kemhteeZu+W9leOAje+8jOWujOaIkOS4quS6uiBHb29nbGUg6LSm5Y+3' +
  '5o6I5p2D5Y2z5Y+v5byA6IGK77yBIiwidW5pbnN0X3N0YXJ0IjoiPT09PT09PT09PT09PT09PSDl' +
  'jbjovb0gQW50aWdyYXZpdHkgVGF2ZXJuIFBsdWdpbiA9PT09PT09PT09PT09PT09IiwidW5pbnN0' +
  'X3JlbW92ZWQiOiLlt7Lnp7vpmaTvvJp7MH0iLCJ1bmluc3Rfc2tpcF9yZXBvIjoi6Lez6L+H5Yig' +
  '6Zmk55uu5b2V77yI5pyq6K+G5Yir5Li65pys5o+S5Lu25LuT5bqT55uu5b2V77yJ77yaezB9Iiwi' +
  'dW5pbnN0X3JlcG9fbG9ja2VkIjoi55uu5b2V6KKr5b2T5YmN57uI56uv5oiW5YW25LuW6L+b56iL' +
  '5Y2g55So77yM5pyq6IO95a6M5YWo5Yig6Zmk77yM6K+35YWz6Zet5Y2g55So5ZCO5omL5Yqo5Yig' +
  '6Zmk77yaezB9IiwidW5pbnN0X25vdGhpbmciOiLmnKrmo4DmtYvliLDlj6/np7vpmaTnmoTmj5Lk' +
  'u7bmrovnlZnmlofku7bjgIIiLCJ1bmluc3RfZG9uZSI6IuWNuOi9veWujOaIkO+8gSIsInVuaW5z' +
  'dF9kb25lX3dpdGhfc3QiOiLljbjovb3lrozmiJDvvIHlt7Lov57lkIzni6znq4vlronoo4XnmoQg' +
  'U2lsbHlUYXZlcm4g5LiA5bm256e76Zmk44CCIiwidW5pbnN0X21hbmFnZWRfZm91bmQiOiLmo4Dm' +
  'tYvliLDpgJrov4fmlrnlvI8gMSDni6znq4vlronoo4XnmoQgU2lsbHlUYXZlcm7vvIjlkKvop5Lo' +
  'ibLljaHkuI7ogYrlpKnorrDlvZXvvInvvJp7MH0iLCJ1bmluc3Rfa2VlcF9wcm9tcHQiOiLmmK/l' +
  'kKbkv53nlZnor6Xni6znq4vphZLppobvvJ9bWS9u77yM6buY6K6k5L+d55WZXSIsInVuaW5zdF9r' +
  'ZXB0X2JhdCI6IuW3suS/neeVmee6r+WumOaWuemFkummhuW5tuabtOaWsOWQr+WKqOW/q+aNt+aW' +
  'ueW8j++8iOS4jeWQq+acrOaPkuS7tu+8jOWcsOWdgCBodHRwOi8vMTI3LjAuMC4xOjE4NzY1L++8' +
  'ie+8mnswfSIsInVuaW5zdF9kYXRhX25vdGUiOiLmj5DnpLrvvJrni6znq4vphZLppobmlbDmja7n' +
  'm67lvZXlt7Lljp/moLfkv53nlZnvvJp7MH0iLCJoZWxwX3RleHQiOiLnlKjms5XvvJpwb3dlcnNo' +
  'ZWxsIC1FeGVjdXRpb25Qb2xpY3kgQnlwYXNzIC1GaWxlIHNjcmlwdHNcXHNldHVwLXdpbmRvd3Mu' +
  'cHMxIFstTW9kZSBkZXNrdG9wfGNsaXxleHRlcm5hbHx1cGRhdGV8dW5pbnN0YWxsfG5vZGVdIFst' +
  'Tm9kZU1vZGVdIFstUGFpcl0gWy1Ob2RlVXBkYXRlXSBbLU5vZGVVbmluc3RhbGxdIFstTm9kZVBv' +
  'cnQgMTg3NjddIFstTm9kZU5ldE1vZGUgYXV0b3x2cG58bGFufHB1YmxpY3xwcm94eV0gWy1Ob2Rl' +
  'UHVibGljSXAgPGlwPl0gWy1Ob2RlTmFtZSA8bmFtZT5dIFstUHVibGljRW5kcG9pbnQgPHVybD5d' +
  'IFstU3RSb290IDznm67lvZU+XSBbLVBvcnQgMTg3NjVdIFstUHJveHkgaHR0cDovLy4uLl0gWy1J' +
  'bnN0YWxsRGlyIDznm67lvZU+XSBbLVJlcG9VcmwgPOWcsOWdgD5dIFstVXBkYXRlXSBbLVVuaW5z' +
  'dGFsbF0gWy1Ob25JbnRlcmFjdGl2ZV0iLCJtZW51X29wdDUiOiIgIDUpIOabtOaWsOacrOaPkuS7' +
  'tiIsInZlcl91bmtub3duIjoi5pyq55+lIiwicHJlc3NfZW50ZXJfZXhpdCI6IuaMieWbnui9pumU' +
  'ruWFs+mXreeql+WPoy4uLiIsInVwZGF0ZV9zdGFydCI6Ij09PT09PT09PT09PT09PT0g5pu05paw' +
  'IEFudGlncmF2aXR5IFRhdmVybiBQbHVnaW4gPT09PT09PT09PT09PT09PSIsInVwZGF0ZV9jaGVj' +
  'a2luZyI6Iuato+WcqOajgOafpeacrOWcsOeJiOacrOS4jui/nOeoi+S7k+W6k+acgOaWsOeJiOac' +
  'rC4uLiIsInVwZGF0ZV92ZXJfbG9jYWwiOiLmnKzlnLDku5PlupPniYjmnKzvvJp7MH0iLCJ1cGRh' +
  'dGVfdmVyX2RlcGxveWVkIjoi5b2T5YmN5bey6YOo572y54mI5pys77yadnswfSIsInVwZGF0ZV92' +
  'ZXJfcmVtb3RlIjoi5LuT5bqT5pyA5paw54mI5pys77yaezB9IiwidXBkYXRlX3Zlcl9yZW1vdGVf' +
  'YmVoaW5kIjoi5LuT5bqT5pyA5paw54mI5pys77yaezB977yI6JC95ZCOIHsxfSDkuKrmj5DkuqTv' +
  'vIkiLCJ1cGRhdGVfcmVtb3RlX3Vua25vd24iOiLmnKrog73ojrflj5bov5znqIvku5PlupPmnIDm' +
  'lrDmj5DkuqTkv6Hmga/vvIjnvZHnu5zlj5fpmZDmiJbmnKrphY3nva7ov5znq6/liIbmlK/vvInv' +
  'vIzlj6/pgInmi6nln7rkuo7mnKzlnLDku6PnoIHnu6fnu63lkIzmraXjgIIiLCJ1cGRhdGVfYWxy' +
  'ZWFkeV9sYXRlc3QiOiLlvZPliY3lt7LmmK/mnIDmlrDniYjmnKzvvJp7MH0iLCJ1cGRhdGVfY29u' +
  'ZmlybV9uZXciOiLmo4DmtYvliLDmlrDniYjmnKzmiJblvoXlkIzmraXlj5jmm7TvvIzmmK/lkKbn' +
  'q4vljbPmm7TmlrDvvJ9bWS9uXSIsInVwZGF0ZV9jb25maXJtX2ZvcmNlIjoi5b2T5YmN5bey5piv' +
  '5pyA5paw54mI5pys77yM5piv5ZCm5LuN6KaB5by65Yi26YeN5paw5p6E5bu65bm25ZCM5q2l77yf' +
  'W3kvTl0iLCJ1cGRhdGVfY29uZmlybV9vZmZsaW5lIjoi5pyq6IO96L+e5o6l6L+c56iL5LuT5bqT' +
  '5qOA5p+l5pu05paw77yM5piv5ZCm5Z+65LqO5b2T5YmN5pys5Zyw5Luj56CB6YeN5paw5p6E5bu6' +
  '5bm25ZCM5q2l77yfW1kvbl0iLCJ1cGRhdGVfY2FuY2VsbGVkIjoi5bey5Y+W5raI5pu05paw77yM' +
  '5pyq5YGa5Lu75L2V5pS55Yqo44CCIiwidXBkYXRlX3JlcG9fbWlzc2luZyI6IuacquajgOa1i+WI' +
  'sOW3suWuieijheeahOaPkuS7tuS7k+W6k+ebruW9le+8mnswfeOAguivt+WFiOmAieaLqSAxLzIv' +
  'MyDlrozmiJDlronoo4XvvIzmiJbpgJrov4cgLUluc3RhbGxEaXIg5oyH5a6a5bey5pyJ5LuT5bqT' +
  '6Lev5b6E44CCIiwidXBkYXRlX2Rlc2t0b3Bfc3luYyI6IuajgOa1i+WIsCBBbnRpZ3Jhdml0eSDm' +
  'oYzpnaLnq6/pg6jnvbLvvIzmraPlnKjlkIzmraXmj5Lku7bkuqfnianvvIjkv53nlZnml6LmnInp' +
  'hY3nva7kuI7kvJror53nu5HlrprvvIkuLi4iLCJ1cGRhdGVfZGVza3RvcF9vayI6IuW3suWujOaI' +
  'kOahjOmdouerr+aPkuS7tuS4juaJmOeuoemFkummhuS6p+eJqeabtOaWsOOAguWmguahjOmdouer' +
  'r+ato+WcqOi/kOihjO+8jOivt+WcqOaPkuS7tumhteWFs+mXreWGjeW8gOWQr+S4gOasoeaPkuS7' +
  'tuS7peWKoOi9veaWsOeJiCBMYXVuY2hlcuOAgiIsInVwZGF0ZV9tYW5hZ2VkX3N5bmMiOiLmo4Dm' +
  'tYvliLDni6znq4vmiZjnrqEgU2lsbHlUYXZlcm7vvIzmraPlnKjlkIzmraXmnIDmlrDmj5Lku7bk' +
  'uqfnianvvIjkuI3mlLnliqjnq6/lj6PkuI7lrZjmoaPvvIkuLi4iLCJ1cGRhdGVfbWFuYWdlZF9v' +
  'ayI6IuW3suWujOaIkOeLrOeri+aJmOeuoSBTaWxseVRhdmVybiDmj5Lku7bmm7TmlrDjgILlpoLp' +
  'hZLppobmraPlnKjov5DooYzvvIzor7flhbPpl63ml6fnqpflj6PlkI7ph43mlrDlj4zlh7vjgIzl' +
  'kK/liqjphZLppoYuYmF044CN44CCIiwidXBkYXRlX2V4dF9zeW5jIjoi5qOA5rWL5Yiw5bey5o6l' +
  '5YWl55qE546w5pyJIFNpbGx5VGF2ZXJu77yM5q2j5Zyo5ZCM5q2l5pyA5paw5o+S5Lu25Lqn54mp' +
  '77yaezB9IiwidXBkYXRlX2V4dF9vayI6IuW3suWujOaIkOeOsOaciSBTaWxseVRhdmVybiDmj5Lk' +
  'u7bmm7TmlrDvvJp7MH3vvIjor7fph43lkK/or6XphZLppobkvb/lhbbnlJ/mlYjvvInjgIIiLCJ1' +
  'cGRhdGVfZXh0X21pc3NpbmciOiLot7Pov4flt7LkuI3lrZjlnKjnmoTlpJbpg6jphZLppobot6/l' +
  'voTvvJp7MH0iLCJ1cGRhdGVfbm9fdGFyZ2V0Ijoi5o+S5Lu25LuT5bqT5Luj56CB5bey5a6M5oiQ' +
  '5ouJ5Y+W5LiO57yW6K+R77yM5L2G5pyq5qOA5rWL5Yiw5bey6YOo572y55uu5qCH77yb5aaC6ZyA' +
  '6YOo572y6K+36YeN5paw6L+Q6KGM6ISa5pys6YCJ5oupIDEvMi8z44CCIiwidXBkYXRlX2RvbmUi' +
  'OiI9PT09PT09PT09PT09PT09IOaPkuS7tuabtOaWsOaIkOWKnyA9PT09PT09PT09PT09PT09Iiwi' +
  'dXBkYXRlX3Zlcl9yZXN1bHQiOiLmm7TmlrDmiJDlip/vvIHniYjmnKzvvJp7MH0gLT4gezF977yI' +
  '5b2T5YmN6L+Q6KGM54mI5pys77yaezF977yJIiwidXBkYXRlX3Zlcl9yZXN1bHRfc2FtZSI6IuWQ' +
  'jOatpeWujOaIkO+8geW9k+WJjeeJiOacrO+8mnswfSIsIm1lbnVfb3B0NiI6IiAgNikg5Y246L29' +
  '5pys5o+S5Lu2IiwiYmF0X25hbWVfbm9kZSI6IuWQr+WKqOi/nOerr+iKgueCuS5iYXQiLCJiYXRf' +
  'bm9kZV9zdGFydGluZyI6IltBbnRpZ3Jhdml0eSBUYXZlcm5dIOato+WcqOWQr+WKqCBSZW1vdGUg' +
  'QUNQIE5vZGXvvIzor7fkv53mjIHmnKznqpflj6PlvIDlkK8uLi4iLCJub2RlX3RpdGxlIjoiPT0g' +
  'QW50aWdyYXZpdHkgVGF2ZXJuIFJlbW90ZSBBQ1AgTm9kZSAoV2luZG93cyDkuIDplK7pg6jnvbIp' +
  'ID09Iiwibm9kZV9uZXRfdGl0bGUiOiI9PSDmmbrog73nvZHnu5zmo4DmtYvvvIhSZW1vdGUgQUNQ' +
  'IE5vZGUg57uE572R5pa55byP77yJID09Iiwibm9kZV9uZXRfdnBuX2RldGVjdGVkIjoi5qOA5rWL' +
  '5YiwIE1lc2ggVlBOIC8gVGFpbHNjYWxlIElQ77yaezB9Iiwibm9kZV9uZXRfbGFuX2RldGVjdGVk' +
  'Ijoi5qOA5rWL5Yiw5bGA5Z+f572RIElQ77yaezB9Iiwibm9kZV9uZXRfb3B0MV9yZWMiOiIgIDEp' +
  'IE1lc2ggVlBOIC8gVGFpbHNjYWxlIOengee9keebtOi/nu+8iOaOqOiNkO+8jOmbtuWFrOe9keaa' +
  'tOmcsu+8iSIsIm5vZGVfbmV0X29wdDEiOiIgIDEpIE1lc2ggVlBOIC8gVGFpbHNjYWxlIOengee9' +
  'keebtOi/niIsIm5vZGVfbmV0X29wdDJfcmVjIjoiICAyKSDlsYDln5/nvZHnm7Tov57vvIhMQU4g' +
  'MC4wLjAuMO+8jOaOqOiNkO+8iSIsIm5vZGVfbmV0X29wdDIiOiIgIDIpIOWxgOWfn+e9keebtOi/' +
  'nu+8iExBTiAwLjAuMC4w77yJIiwibm9kZV9uZXRfb3B0MyI6IiAgMykg5YWs572R6Ieq562+IEhU' +
  'VFBTIOebtOi/nu+8iOmbtuWfn+WQjS/pm7blj43ku6PvvIzoh6rliqjnlJ/miJAgRUNEU0EgUC0y' +
  'NTYg6K+B5Lmm77yJIiwibm9kZV9uZXRfb3B0NCI6IiAgNCkg5bey5pyJ5Y+N5ZCR5Luj55CGIC8g' +
  'U1NIIOmap+mBk++8iOS7heebkeWQrCAxMjcuMC4wLjHvvIkiLCJub2RlX25ldF9wcm9tcHQiOiLo' +
  'r7fpgInmi6nnu4TnvZHmlrnlvI8gWzEvMi8zLzTvvIzpu5jorqQgezB9XSIsIm5vZGVfbmV0X2lu' +
  'dmFsaWQiOiLpnZ7ms5Xnu4TnvZHpgInmi6nvvJp7MH0iLCJub2RlX3Zwbl9taXNzaW5nIjoi5pyq' +
  '5qOA5rWL5YiwIFRhaWxzY2FsZSAvIFdpcmVHdWFyZCAvIFplcm9UaWVyIC8gRWFzeVRpZXIgLyBO' +
  'ZWJ1bGEg6Jma5ouf572R5Y2hIElQ77yM6K+35pS555SoIGxhbi9wdWJsaWMvcHJveHnjgIIiLCJu' +
  'b2RlX3B1Yl9pcF9wcm9tcHQiOiLor7fovpPlhaXlhaznvZEgSVDvvIjnlKjkuo7lhpnlhaXoh6rn' +
  'rb4gSFRUUFMg6K+B5LmmIFNBTu+8iSIsIm5vZGVfY2VydF9vayI6IuW3sueUn+aIkOWGhee9riBF' +
  'Q0RTQSBQLTI1NiBIVFRQUyDor4HkuabvvJp7MH0iLCJub2RlX2NlcnRfZXJyIjoi55Sf5oiQ6Ieq' +
  '562+IEhUVFBTIOivgeS5puWksei0pe+8jOivt+WuieijhSBPcGVuU1NMIOaIluajgOafpSBQb3dl' +
  'clNoZWxsIOeOr+Wig+OAgiIsIm5vZGVfbG9naW5fcHJvbXB0Ijoi5piv5ZCm546w5Zyo5Zyo5pys' +
  '5py657uI56uv5omn6KGMIGFneSBhY3AgLS1sb2dpbiDnmbvlvZUgR29vZ2xlIOi0puWPt++8n++8' +
  'iOWbnui9pum7mOiupO+8muWQpu+8jOmFjeWvueWQjuWcqOmFkummhuaOp+WItuWPsOeCueOAjOe9' +
  'kemhteeZu+W9leOAjeabtOaWueS+v++8m+WmguacieWuieWFqOmhvuiZkeaDs+WcqOe7iOerr+eZ' +
  'u+W9leivt+i+k+WFpSB577yJIiwibm9kZV9md19wcm9tcHQiOiLmmK/lkKbkuLrnq6/lj6MgezB9' +
  'IOa3u+WKoCBXaW5kb3dzIOmYsueBq+WimeaUvuihjOinhOWIme+8iOmcgOeuoeeQhuWRmOadg+mZ' +
  'kO+8ie+8n++8iOWbnui9pum7mOiupO+8muaYr++8jOi+k+WFpSBuIOi3s+i/h++8iSIsIm5vZGVf' +
  'Zndfb2siOiLlt7Lmt7vliqDpmLLngavlopnlhaXnq5nop4TliJnvvIjnq6/lj6MgezB977yJ44CC' +
  'Iiwibm9kZV9md19za2lwIjoi5pyq6IO96Ieq5Yqo5re75Yqg6Ziy54Gr5aKZ6KeE5YiZ77yM5aaC' +
  '5bGA5Z+f572R5peg5rOV6L+e6YCa6K+35omL5Yqo5pS+6KGM56uv5Y+jIHswfeOAgiIsIm5vZGVf' +
  'cGFpcl9vayI6IuS4gOmUrumFjeWvueS4su+8iOS7heWcqOW9k+WJjeaOp+WItuWPsOaYvuekuu+8' +
  'jOS4jeS8muWGmeWFpeaXpeW/l+aWh+S7tu+8ie+8miIsIm5vZGVfcGFpcl9oaW50Ijoi6K+35aSN' +
  '5Yi25pW06KGMIGFneS1ub2RlOi8vdjEvLi4u77yM57KY6LS05YiwIFNpbGx5VGF2ZXJu44CM6auY' +
  '57qn6K6+572uIC0+IOa3u+WKoOiKgueCuSAtPiDnspjotLTkuIDplK7phY3lr7nkuLLjgI3jgIIi' +
  'LCJub2RlX3BhaXJfcHJveHlfaGludCI6IuWPjeS7oyAvIFNTSCDpmqfpgZPmj5DnpLrvvJrlnKgg' +
  'U2lsbHlUYXZlcm4g57KY6LS05q2k6YWN5a+55Liy5ZCO77yM5bCG6K6/6Zeu5Zyw5Z2A5pS55Li6' +
  '5oKo55qEIGh0dHBzOi8vPOWfn+WQjT4g5oiW6L2s5Y+R56uv5Y+j44CCIiwibm9kZV91cGRhdGVf' +
  'b2siOiJSZW1vdGUgQUNQIE5vZGUg5pu05paw5a6M5oiQ77yI5bey5L+d55WZ6IqC54K55a+G6ZKl' +
  '44CB6K+B5Lmm5LiO6YWN572u77yJ44CCIiwibm9kZV91bmluc3Rfb2siOiJSZW1vdGUgQUNQIE5v' +
  'ZGUg5Y246L295a6M5oiQ77yI5bey5L+d55WZIE5vZGUuanPjgIFHaXTjgIFhZ3kg5Yet5o2u5LiO' +
  '6IqC54K55pWw5o2u77yJ44CCIiwibm9kZV9zdGFydF9iYXRfaGludCI6IuWBnOatouWQjuWPsOiK' +
  'gueCue+8muWPjOWHu+OAjOWBnOatoui/nOerr+iKgueCuS5iYXTjgI3jgILph43mlrDlkK/liqjv' +
  'vJrlgZzmraLlkI7lj4zlh7vjgIzlkK/liqjov5znq6/oioLngrkuYmF044CN44CCIiwibm9kZV9w' +
  'b3J0X3Byb21wdCI6Iuivt+i+k+WFpei/nOerr+iKgueCueebkeWQrOerr+WPo++8iDEwMjQtNjU1' +
  'MzXvvIzlm57ovabpu5jorqTvvJoxODc2N++8iSIsIm5vZGVfYm9vdF9wcm9tcHQiOiLmmK/lkKbo' +
  'rqnov5znq6/oioLngrnlvIDmnLrlkI7lnKjlvZPliY3nlKjmiLfnmbvlvZXml7boh6rliqjlkI7l' +
  'j7DlkK/liqjvvJ/vvIjlm57ovabpu5jorqTvvJrmmK/vvIzovpPlhaUgbiDku4XmnKzmrKHlkK/l' +
  'iqjkuI3orr7lvIDmnLroh6rlkK/vvIkiLCJub2RlX2Jvb3RfaGludCI6IuWPlua2iOW8gOacuuiH' +
  'quWQr++8muWIoOmZpOWQr+WKqOmhuSB7MH0iLCJub2RlX2NvbW1hbmRzIjoi5ZyoIFBvd2VyU2hl' +
  'bGwg5Lit6YeN5paw5p+l55yL6YWN5a+55Liy77yaezB9IC1QYWlyezF944CC5Y246L296IqC54K5' +
  '77yaezB9IC1Ob2RlVW5pbnN0YWxsezF9Iiwibm9kZV9zdGFydGVkIjoi6L+c56uv6IqC54K55bey' +
  '5Zyo5ZCO5Y+w5ZCv5Yqo77yI56uv5Y+jIHswfe+8ieOAgiIsIm5vZGVfZmFpbGVkIjoi6L+c56uv' +
  '6IqC54K55pyq6IO95ZCv5Yqo77yM6K+35Y+M5Ye744CM5ZCv5Yqo6L+c56uv6IqC54K5LmJhdOOA' +
  'jeafpeeci+mUmeivr+OAgiIsIm5vZGVfcGFpcl9mYWlsZWQiOiLml6Dms5XnlJ/miJDphY3lr7nk' +
  'uLLvvIzor7fmo4Dmn6XoioLngrnlronoo4Xnm67lvZXlkozphY3nva7jgIIiLCJub2RlX3BhaXJf' +
  'Y29weSI6IuW3suiHquWKqOWkjeWItuWIsOWJqui0tOadv++8jOS5n+WPr+S7juS4iuaWueaJi+WK' +
  'qOWkjeWItiIsIm5vZGVfcGFpcl93YWl0Ijoi6YWN5a+55Liy5bey5pi+56S65Zyo5LiK5pa544CC' +
  '5aSN5Yi25a6M5q+V5ZCO6K+355u05o6l54K55Ye756qX5Y+j5Y+z5LiK6KeS5YWz6Zet77yM5oiW' +
  '6L6T5YWlIGV4aXQg5ZCO5Zue6L2m6YCA5Ye6IiwiYmF0X3N0b3Bfbm9kZSI6IuWBnOatoui/nOer' +
  'r+iKgueCuS5iYXQiLCJub2RlX2FjY2VsZXJhdG9yIjoi5Yqg6YCf5ZmoIiwibm9kZV9sYW5fcHJv' +
  'bXB0Ijoi5pys5py65bGA5Z+f572RIElQ77yaezB977yI55u05o6l5Zue6L2m56Gu6K6k77yb6Iul' +
  '5pys5py65aSa572R5Y2h5oiW5qOA5rWL5LiN5YeG77yM5Y+v5pS55aGr5pys5py65YW25LuW572R' +
  '5Y2hIElQ77yJIiwibm9kZV9sYW5fbWlzc2luZyI6Iuivt+i+k+WFpeWxgOWfn+e9kSBJUHY0IOWc' +
  'sOWdgCIsIm5vZGVfYnVpbGQiOiLmraPlnKjmnoTlu7rov5znq6/oioLngrnigKYiLCJub2RlX3N1' +
  'Yl90aXRsZSI6IuajgOa1i+WIsOacrOacuuW3sumDqOe9sui/nOerr+i/kOihjOiKgueCue+8iGFn' +
  'eS10YXZlcm4tbm9kZe+8ie+8jOivt+mAieaLqeaTjeS9nO+8miIsIm5vZGVfc3ViXzEiOiIgIDEp' +
  'IOabtOaWsOeOsOaciei/nOerr+iKgueCue+8iOS/neeVmeWvhumSpeOAgeivgeS5puS4juerr+WP' +
  'o++8jOaegemAn+e8luivkemHjeWQr++8jOaOqOiNkO+8iSIsIm5vZGVfc3ViXzIiOiIgIDIpIOmH' +
  'jeaWsOmFjee9ruW5tuimhueblumDqOe9su+8iOS/ruaUueerr+WPoyAvIOe7hOe9keaWueW8jyAv' +
  'IOW8gOacuuiHquWQr++8iSIsIm5vZGVfc3ViXzMiOiIgIDMpIOmHjeaWsOafpeeci+S4gOmUrumF' +
  'jeWvueS4siIsIm5vZGVfc3ViXzQiOiIgIDQpIOWNuOi9vei/nOerr+iKgueCuSIsIm5vZGVfc3Vi' +
  'X3Byb21wdCI6Iuivt+i+k+WFpSAxLzIvMy80IFvpu5jorqQgMV0iLCJub2RlX3N1Yl9pbnZhbGlk' +
  'Ijoi6Z2e5rOV6YCJ5oup77yaezB977yI6K+36L6T5YWlIDHjgIEy44CBMyDmiJYgNO+8iSIsIm5v' +
  'ZGVfcG9ydF9zZWxmIjoi5qOA5rWL5Yiw5pys5py65bey5pyJ6L+c56uv6IqC54K55q2j5Zyo5L2/' +
  '55So56uv5Y+jIHswfe+8jOe7p+e7reWwhuiHquWKqOmHjeWQr+aOpeeuoeivpeerr+WPoyIsIm5v' +
  'ZGVfcG9ydF9jb25mbGljdF9vd25lciI6Iuerr+WPoyB7MH0g5bey6KKr5Y2g55So77yI5Y2g55So' +
  '6L+b56iL77yaezF977yJ77yM6K+35pu05o2i5YW25LuW56uv5Y+j5Y+344CCIiwibm9kZV91cGRh' +
  'dGVfcm91dGVkIjoi5qOA5rWL5Yiw5b2T5YmN5Li75py65LuF6YOo572y5LqG6L+c56uv6L+Q6KGM' +
  '6IqC54K577yI5pyq5a6J6KOFIFNpbGx5VGF2ZXJuIOahpeaOpeaPkuS7tu+8ie+8jOiHquWKqOWI' +
  'h+aNouS4uui/nOerr+iKgueCueaegemAn+abtOaWsC4uLiIsIm5vZGVfc3VtbWFyeV9iYW5uZXIi' +
  'OiIgIOmHjeimgeS/oeaBr++8muS4gOmUrumFjeWvueS4suS4juW4uOeUqOeuoeeQhuWRveS7pCAg' +
  'Iiwibm9kZV9idWlsZF9taXNzaW5nIjoi5pyq5om+5Yiw6L+c56uv6IqC54K557yW6K+R5Lqn54mp' +
  '77yIezB977yJ77yM5LuT5bqT55uu5b2V5Y+v6IO95bey6L+H5pyf5oiW5p6E5bu65pyq55Sf5oiQ' +
  '6L6T5Ye677yM6K+35qOA5p+l5Luj56CB5ZCO6YeN6K+V44CCIiwibm9kZV9mYWlsZWRfZGV0YWls' +
  'Ijoi6L+c56uv6IqC54K55pyq6IO95ZCv5Yqo77yM6ZSZ6K+v5pGY6KaB77yaezB9IiwiY2xpZW50' +
  'X2hlbHAiOiIgIC1Ta2lwQWd5ICDku4Xlronoo4XphZLppoblrqLmiLfnq6/vvIzot7Pov4fmnKzm' +
  'nLogYWd5IOWuieijheS4jumqjOivge+8jOabtOaWsOayv+eUqOatpOmAieaLqeOAglxuICAtV2l0' +
  'aEFneSAg5oGi5aSN5a6M5pW05a6i5oi356uv5a6J6KOF77yM5a6J6KOF5oiW5aSN55So5pys5py6' +
  'IGFneeOAgiIsImNsaWVudF9jb25mbGljdCI6IuS4jeiDveWQjOaXtuaMh+WumiAtU2tpcEFneSDl' +
  'kowgLVdpdGhBZ3njgIIiLCJjbGllbnRfZGVza3RvcF9lcnJvciI6IuahjOmdouaPkuS7tumDqOe9' +
  'sumcgOimgeacrOacuiBhZ3nvvIwtU2tpcEFneSDku4XpgILnlKjkuo7phZLppoblrqLmiLfnq6/j' +
  'gIIiLCJjbGllbnRfZnVsbCI6IiAgMSkg5pys5py65a6J6KOFL+WkjeeUqCBhZ3kgQ0xJ77yI5a6M' +
  '5pW05a6J6KOF77yM6buY6K6k77yJIiwiY2xpZW50X3JlbW90ZSI6IiAgMikg5LuF6KOF6YWS6aaG' +
  '5o6n5Yi25Y+w5o+S5Lu277yI6Lez6L+H5pys5py6IGFnee+8jOeUqOS6jui/nuaOpeW3sumDqOe9' +
  'sueahOi/nOerr+i/kOihjOiKgueCue+8iSIsImNsaWVudF9wcm9tcHQiOiLor7fpgInmi6nlrono' +
  'o4XmlrnlvI8gW+Wbnui9puS9v+eUqCB7MH1dIiwiY2xpZW50X2ludmFsaWQiOiLor7fovpPlhaUg' +
  'MSDmiJYgMuOAgiIsImNsaWVudF9wcm9maWxlX2Vycm9yIjoi5peg5rOV6K+75Y+W5a6J6KOF5YGP' +
  '5aW9IHswfe+8jOivt+ajgOafpeaWh+S7tuaIluaMh+WumiAtU2tpcEFneSAvIC1XaXRoQWd544CC' +
  'IiwiY2xpZW50X3ZlcnNpb25fZXJyb3IiOiJhZ3kgLS12ZXJzaW9uIOaJp+ihjOWksei0pe+8iOmA' +
  'gOWHuueggSB7MH3vvInjgIIiLCJjbGllbnRfZmFsbGJhY2siOiLmmK/lkKbot7Pov4fmnKzmnLog' +
  'YWd577yM5pS55Li657qv6L+c56uv5a6i5oi356uv5qih5byP57un57ut5a6J6KOF77yfW3kvTl0i' +
  'LCJjbGllbnRfYWd5X2Vycm9yIjoiezB9IOS7hei/nuaOpei/nOerr+iKgueCueWPr+i/veWKoCAt' +
  'U2tpcEFneeOAgiIsImNsaWVudF9za2lwX2Rlc2t0b3AiOiLnuq/ov5znq6/mm7TmlrDmqKHlvI/l' +
  't7Lot7Pov4fmoYzpnaLmj5Lku7bpg6jnvbLvvIzku4Xmm7TmlrDphZLppobmj5Lku7bjgIIiLCJj' +
  'bGllbnRfcGFpciI6IuaJk+W8gOmFkummhiDihpIg5o6n5Yi25Y+wIOKGkiDmjqfliLbkuK3lv4Pv' +
  'vIzngrnlh7vjgIwrIOa3u+WKoOi/nOerr+iKgueCueOAje+8jOeymOi0tOi/nOerr+iKgueCueaP' +
  'kOS+m+eahCBhZ3ktbm9kZTovL3YxLy4uLiDphY3lr7nkuLLjgIIiLCJjbGllbnRfZHVwbGljYXRl' +
  'X3VpIjoi5qOA5rWL5Yiw6YeN5aSNIFVJIOWJr+acrO+8jOaXoOazleehruiupOWuieijheS9jee9' +
  'ru+8jOivt+aJi+WKqOa4heeQhu+8mnswfSDlkowgezF9IiwiY2xpZW50X3Jlc3RvcmUiOiIgIDEp' +
  'IOacrOacuuWuieijhS/lpI3nlKggYWd5IENMSe+8iOaBouWkjeWujOaVtOWuieijhe+8iSIsImV4' +
  'dF9jZmdfd2lsbF9lbmFibGUiOiLlt7Lnoa7orqTvvJrpg6jnvbLlrozmiJDlkI7lsIboh6rliqjl' +
  'pIfku70gY29uZmlnLnlhbWwg5bm25byA5ZCvIGVuYWJsZVNlcnZlclBsdWdpbnM6IHRydWXjgIIi' +
  'LCJleHRfcmVzdGFydF9wcm9tcHQiOiLmo4DmtYvliLDor6UgU2lsbHlUYXZlcm7vvIjnq6/lj6Mg' +
  'ezB977yJ5q2j5Zyo6L+Q6KGM77yM5piv5ZCm55Sx6ISa5pys5biu5oKo6YeN5ZCv5Lul56uL5Y2z' +
  '55Sf5pWI77yfW1kvbl0iLCJleHRfcmVzdGFydF9vayI6IuW3suS4uuaCqOmHjeWQryBTaWxseVRh' +
  'dmVybu+8iGh0dHA6Ly8xMjcuMC4wLjE6ezB9L++8ie+8jOivt+WIt+aWsOa1j+iniOWZqOOAgiIs' +
  'ImV4dF9yZXN0YXJ0X3NraXBwZWQiOiLlt7Lot7Pov4foh6rliqjph43lkK/vvIzor7fmiYvliqjp' +
  'h43lkK8gU2lsbHlUYXZlcm4g5bm25Yi35paw5rWP6KeI5Zmo44CCIiwic3RfY3VycmVudCI6IuW9' +
  'k+WJjeebruW9lSIsInN0X3Byb2Nlc3MiOiLov5DooYzkuK0iLCJzdF9oaXN0b3J5Ijoi5Y6G5Y+y' +
  '6K6w5b2VIiwic3Rfc2NyaXB0Ijoi6ISa5pys55uu5b2VIiwic3Rfc2hvcnRjdXQiOiLlv6vmjbfm' +
  'lrnlvI8iLCJzdF9zY2FuIjoi55uu5b2V5omr5o+PIiwic3RfYnJvd3NlIjoi6K+36YCJ5oupIFNp' +
  'bGx5VGF2ZXJuIOagueebruW9lSIsInN0X2Jyb3dzZV9vcHRpb24iOiIgIEIpIOW8ueWHuueql+WP' +
  'o+mAieaLqeaWh+S7tuWkuSIsInN0X2Jyb3dzZV9wcm9tcHQiOiLmjIkgQiDlvLnlh7rnqpflj6Pp' +
  'gInmi6nmlofku7blpLnvvIzmiJbmjIkgMCDmiYvliqjovpPlhaXot6/lvoQgW+m7mOiupCBCXSIs' +
  'InN0X2Jyb3dzZV9lcnJvciI6IuaXoOazleaJk+W8gOmAieaLqeeql+WPo++8jOivt+aUueeUqOe8' +
  'luWPt+aIluaJi+WKqOi+k+WFpeOAgiIsInN0X21hbmFnZWQiOiLkuI3og73lsIbmiZjnrqHphZLp' +
  'pobkvZzkuLrlpJbpg6jphZLppobmjqXlhaXjgIIiLCJleHRfbGlua19lcnJvciI6IuaXoOazleeh' +
  'ruiupOebruW9lemTvuaOpeeahOWunumZhei3r+W+hOOAgiIsImxvY2tfcmVwYWlyZWQiOiLlt7Lo' +
  'v5jljp8gbnBtIOiHquWKqOihpeWFpeeahOagueWMhSBsaWNlbnNlIOWtl+aute+8iHBhY2thZ2Ut' +
  'bG9jay5qc29u77yJ44CCIiwicHVsbF9mYWlsZWQiOiJnaXQgcHVsbCAtLWZmLW9ubHkg5aSx6LSl' +
  '77yM5pu05paw5bey5Lit5q2i44CC6K+35qOA5p+l5pys5Zyw5L+u5pS544CB5YiG5pSv54q25oCB' +
  '5oiW572R57uc6L+e5o6l44CCIiwiZGVwc19mYWlsZWQiOiJucG0g5L6d6LWW5a6J6KOF5aSx6LSl' +
  '77yIZXhpdD17MH3vvInjgIIiLCJ1cGRhdGVfY2hlY2tfdW5rbm93biI6IuacquiDveiOt+WPlui/' +
  'nOeoi+eJiOacrOOAgkdpdCDku5PlupPlv4Xpobvmi4nlj5bmiJDlip/lkI7miY3kvJrmnoTlu7rj' +
  'gIIiLCJ1cGRhdGVfcmV0cnkiOiLmmK/lkKbnu6fnu63lsJ3or5Xmm7TmlrDvvJ9bWS9uXSJ9'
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

function Ensure-NodeJs {
  Refresh-SessionPath
  $major = Get-NodeMajorVersion
  if ($major -ge 20) {
    Write-Ok (Format-Msg $script:M.node_ok @($major))
    return
  }

  Write-Step $script:M.node_installing
  $indexJson = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json'
  $ltsEntry = $indexJson | Where-Object { $_.lts } | Select-Object -First 1
  if (-not $ltsEntry -or -not $ltsEntry.version) {
    throw $script:M.node_parse_err
  }
  $ltsVer = [string]$ltsEntry.version
  $msiPath = Join-Path $env:TEMP "node-$ltsVer-x64.msi"
  $msiUrl = "https://nodejs.org/dist/$ltsVer/node-$ltsVer-x64.msi"
  Write-Step (Format-Msg $script:M.node_downloading @($ltsVer))
  Invoke-WebRequest -Uri $msiUrl -OutFile $msiPath -UseBasicParsing
  Write-Step (Format-Msg $script:M.node_msi_running @($ltsVer))
  $proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList "/i `"$msiPath`" /qn /norestart" -Wait -PassThru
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
  $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/git-for-windows/git/releases/latest'
  $assets = @($release.assets)
  $asset = $assets | Where-Object { $_.name -match '^Git-.*-64-bit\.exe$' } | Select-Object -First 1
  if (-not $asset -or -not $asset.browser_download_url) {
    throw $script:M.git_parse_err
  }
  $setupPath = Join-Path $env:TEMP 'git-for-windows-setup.exe'
  Write-Step (Format-Msg $script:M.git_downloading @($asset.name))
  Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $setupPath -UseBasicParsing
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
    Invoke-WebRequest -UseBasicParsing -Uri 'https://antigravity.google/cli/install.ps1' -OutFile $installer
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
    $containers = 'AI','Tools','Apps','Games','Software','Programs','Portable','Dev','Workspace','Downloads','tmp','SillyTavern-Launcher'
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
  param([string]$RepoDir)
  Get-NodeDataDir
  Join-Path $env:USERPROFILE '.agy-tavern-node'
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
    if (Test-Path -LiteralPath $file -PathType Leaf) {
      $line = [IO.File]::ReadAllText($file).Replace('%%', '%')
      if ($line -match '--data-dir(?:=|\s+)("[^"]+"|\S+)') {
        $raw = $Matches[1].Trim('"')
        if ([IO.Path]::IsPathRooted($raw)) { $raw } else { Join-Path $RepoDir $raw }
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
  $content = ($lines -join "`r`n") + "`r`n"
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($TargetPath, $content, $utf8NoBom)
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

  $preservedPaths = @(Get-PreservedNodePaths $InstallDir)
  # 0. Stop any running Remote ACP Node and clean up its launchers & startup entries (keeps .agy-tavern-node data).
  try {
    Stop-RemoteNode -RepoDir $InstallDir
  } catch {
  }
  foreach ($startupFile in @((Get-NodeStartupPath), (Get-LegacyNodeStartupPath))) {
    if (Remove-PathIfPresent -TargetPath $startupFile) { $removedAny = $true }
  }

  # 1. Remove Antigravity global plugin dir (never touches other plugins or ~/.gemini config).
  if (Remove-PathIfPresent -TargetPath (Get-GlobalPluginDir)) { $removedAny = $true }

  # 2. Remove Desktop & repo shortcut bats created by this installer (including Remote Node bats).
  $desktopDir = Get-NodeDesktopDir
  if ($desktopDir -and (Test-Path -LiteralPath $desktopDir)) {
    foreach ($batName in @($script:M.bat_name_desktop, $script:M.bat_name_cli, $script:M.bat_name_node, $script:M.bat_stop_node)) {
      if (Remove-PathIfPresent -TargetPath (Join-Path $desktopDir $batName)) { $removedAny = $true }
    }
  }
  if ($InstallDir -and (Test-Path -LiteralPath $InstallDir -PathType Container)) {
    foreach ($batName in @($script:M.bat_name_node, $script:M.bat_stop_node)) {
      if (Remove-PathIfPresent -TargetPath (Join-Path $InstallDir $batName)) { $removedAny = $true }
    }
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
  $managedRoot = Get-ManagedPluginDataDir
  $cliRoot = Get-CliPluginDataDir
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
    }
  }

  # 5. Remove cloned plugin repo dir ONLY if confirmed to be our plugin repo.
  if ($InstallDir -and (Test-Path -LiteralPath $InstallDir -PathType Container)) {
    $hasManifest = Test-Path -LiteralPath (Join-Path $InstallDir 'plugin.json') -PathType Leaf
    $hasScript = Test-Path -LiteralPath (Join-Path $InstallDir 'scripts\setup-windows.ps1') -PathType Leaf
    if (Test-ContainsPreservedData $InstallDir $preservedPaths) {
      Write-WarnLine "Keeping directory containing user data: $InstallDir"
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
      $standaloneBat = Join-Path $managedRoot $script:M.bat_name_cli
      Write-StandaloneStBat -TargetPath $standaloneBat -ManagedDataDir $managedRoot -StPort 18765
      if ($desktopDir -and (Test-Path -LiteralPath $desktopDir)) {
        $desktopStandaloneBat = Join-Path $desktopDir $script:M.bat_name_cli
        Write-StandaloneStBat -TargetPath $desktopStandaloneBat -ManagedDataDir $managedRoot -StPort 18765
        Write-Ok (Format-Msg $script:M.uninst_kept_bat @($desktopStandaloneBat))
      } else {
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
  $hasDeployedMismatch = [bool]$deployedVer -and [bool]$localVer -and ($deployedVer -ne $localVer)
  $hasUpdate = $hasRemoteUpdate -or $hasDeployedMismatch

  return @{
    LocalVersion = $localVer
    LocalCommit = $localCommit
    LocalLabel = (Format-VersionLabel -Version $localVer -Commit $localCommit)
    DeployedVersion = $deployedVer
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
    [bool]$NonInteractiveFlag = $false,
    [string]$ClientMode = ''
  )
  $ClientMode = Resolve-ClientMode -ExplicitMode $ClientMode
  $candidateDir = if ($ExplicitInstallDir) { $ExplicitInstallDir } else { $DefaultInstallDir }
  if ($ClientMode -ne 'remote-only' -and -not $ExplicitStRoot -and -not (Test-ExistingStBridge) -and (Test-ExistingRemoteNode -InstallDir $candidateDir)) {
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
  $content = ($lines -join "`r`n") + "`r`n"
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($TargetPath, $content, $utf8NoBom)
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
    $exclude = '^uu$|uu\b|wintun|tap-windows|clash|mihomo|sing-box|meta|leigod|netch|radmin|hamachi|vethernet|wsl|docker|hyper-v|vmware|virtualbox|vbox|virtual|' + $script:M.node_accelerator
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
  foreach ($url in @('https://api.ipify.org', 'https://ifconfig.me/ip')) {
    try {
      $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 4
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
  $nodeData = Get-NodeDataDir
  $tlsDir = Join-Path $nodeData 'tls'
  if (-not (Test-Path -LiteralPath $tlsDir)) {
    New-Item -ItemType Directory -Path $tlsDir -Force | Out-Null
  }
  $certPath = Join-Path $tlsDir 'cert.pem'
  $keyPath = Join-Path $tlsDir 'key.pem'

  $openssl = Find-OpenSslExe
  if ($openssl) {
    $cnfPath = Join-Path $tlsDir 'openssl-node.cnf'
    try {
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
      & $openssl ecparam -name prime256v1 -genkey -noout -out $keyPath 2>$null
      if ($LASTEXITCODE -eq 0) {
        & $openssl req -new -x509 -sha256 -key $keyPath -out $certPath -days 3650 `
          -config $cnfPath 2>$null
        if ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $certPath) -and (Test-Path -LiteralPath $keyPath)) {
          Write-Ok (Format-Msg $script:M.node_cert_ok @($certPath))
          return @{ CertPath = $certPath; KeyPath = $keyPath }
        }
      }
    } finally {
      Remove-Item -LiteralPath $cnfPath -Force -ErrorAction SilentlyContinue
    }
  }

  try {
    $cert = New-SelfSignedCertificate -DnsName 'agy-tavern-node' -CertStoreLocation 'Cert:\CurrentUser\My' `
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
      Remove-Item -LiteralPath ("Cert:\CurrentUser\My\" + $cert.Thumbprint) -Force -ErrorAction SilentlyContinue
      Write-Ok (Format-Msg $script:M.node_cert_ok @($certPath))
      return @{ CertPath = $certPath; KeyPath = $keyPath }
    }
  } catch {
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
  if (Test-Path -LiteralPath $legacy) {
    Remove-Item -LiteralPath $legacy -Force -ErrorAction SilentlyContinue
  }
  if (Confirm-NodeOption $script:M.node_boot_prompt) {
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($startup))
    $lines = @(
      '@echo off'
      ('cd /d "{0}"' -f $RepoDir.Replace('%', '%%'))
      ('start "Antigravity Remote Node" /min {0}' -f $CommandLine.Replace('%', '%%'))
    )
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllLines($startup, $lines, $utf8NoBom)
  } elseif (Test-Path -LiteralPath $startup) {
    Remove-Item -LiteralPath $startup -Force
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
  param([string]$RepoDir, [string]$CommandLine, [string]$DesktopDir)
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
    'powershell.exe -NoProfile -File ".\scripts\setup-windows.ps1" -NodeStop -InstallDir "%CD%" -NonInteractive'
    'if errorlevel 1 pause'
  )
  $encoding = New-Object System.Text.UTF8Encoding($false)
  foreach ($dir in @($RepoDir, $DesktopDir)) {
    if (-not $dir -or -not (Test-Path -LiteralPath $dir -PathType Container)) { continue }
    [IO.File]::WriteAllLines((Join-Path $dir $script:M.bat_name_node), $launch, $encoding)
    [IO.File]::WriteAllLines((Join-Path $dir $script:M.bat_stop_node), $stop, $encoding)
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
  Write-NodeLaunchers -RepoDir $RepoDir -CommandLine $commandLine -DesktopDir (Get-NodeDesktopDir)
  Set-NodeStartup -CommandLine $commandLine -RepoDir $RepoDir -Interactive $Interactive
  $errFile = Join-Path ([System.IO.Path]::GetTempPath()) ('agy-node-stderr-' + [Guid]::NewGuid().ToString('N') + '.log')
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
  if ($Interactive -and [Environment]::UserInteractive -and -not $PSSenderInfo) {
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
  foreach ($proc in (Get-CimInstance Win32_Process -Filter "Name = 'node.exe'")) {
    if ($proc.CommandLine -match $pattern) {
      $arguments = $Matches[1]
      if ($arguments -notmatch '--(print-|save-)' -and $arguments -match '\s--port[= ](\d+)(?:\s|$)') {
        [pscustomobject]@{ Id = $proc.ProcessId; Created = $proc.CreationDate; Arguments = $arguments; Port = [int]$Matches[1] }
      }
    } elseif ($proc.CommandLine -match '\s"?dist\\remote-node\\index\.mjs"?\s+--host') {
      Write-WarnLine 'Relative node entry detected. Verify its installation and restart it manually.'
    }
  }
}

function Test-UpdatedNodeHealth {
  param($Child, $Previous, [string]$ExpectedCommit, [string]$RepoDir)
  $nodeData = Get-NodeDataDir
  if ($Previous.Arguments -match '--data-dir(?:=|\s+)("[^"]+"|\S+)') {
    $nodeData = $Matches[1].Trim('"')
    if (-not [IO.Path]::IsPathRooted($nodeData)) { $nodeData = Join-Path $RepoDir $nodeData }
  }
  $port = $Previous.Port
  for ($attempt = 0; $attempt -lt 10; $attempt++) {
    if ($Child.WaitForExit(500)) { return $false }
    try {
      $listener = Get-NetTCPConnection -LocalPort $port -State Listen -OwningProcess $Child.Id -ErrorAction Stop | Select-Object -First 1
      if (-not $listener) { continue }
      # Limit authenticated probes to a child-owned loopback listener.
      if ($listener.LocalAddress -notin @('127.0.0.1', '0.0.0.0') -or $Previous.Arguments -match '--tls-cert') { return $false }
      $token = $env:AGY_REMOTE_NODE_SECRET
      if (-not $token) {
        $configFile = Join-Path $nodeData ('node-config' + '.json')
        $token = ([IO.File]::ReadAllText($configFile) | ConvertFrom-Json).secret
      }
      if (-not $token) { return $false }
      $request = [Net.HttpWebRequest]::Create("http://127.0.0.1:$port/node/v1/health")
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
    [bool]$NonInteractiveFlag = $false
  )
  if ($NonInteractiveFlag -or [Console]::IsInputRedirected) { return }
  if (-not (Confirm-NodeOption (Format-Msg $script:M.node_fw_prompt @($NodePort)))) { return }
  try {
    $ruleName = "AgyTavernRemoteNode-$NodePort"
    & netsh.exe advfirewall firewall delete rule name="$ruleName" 2>$null | Out-Null
    & netsh.exe advfirewall firewall add rule name="$ruleName" dir=in action=allow protocol=TCP localport=$NodePort 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
      Write-Ok (Format-Msg $script:M.node_fw_ok @($NodePort))
      return
    }
  } catch {
  }
  Write-WarnLine (Format-Msg $script:M.node_fw_skip @($NodePort))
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
    [string]$CertPath = ''
  )
  $entry = Join-Path $InstallDir 'dist\remote-node\index.mjs'
  if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) { return }
  $cliArgs = @($entry, '--save-pair-meta', '--host', $BindHost, '--port', [string]$NodePort)
  if ($Endpoint) { $cliArgs += @('--public-endpoint', $Endpoint) }
  if ($NodeName) { $cliArgs += @('--node-name', $NodeName) }
  if ($CertPath) { $cliArgs += @('--tls-cert', $CertPath) }
  & node.exe @cliArgs *> $null
}

function Invoke-NodePair {
  param(
    [string]$InstallDir,
    [int]$NodePort = 0,
    [string]$Endpoint = '',
    [string]$NodeName = '',
    [string]$CertPath = ''
  )
  $entry = Join-Path $InstallDir 'dist\remote-node\index.mjs'
  $cliArgs = @($entry, '--print-pairing')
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
      '^(-Update|--update)$' { $opts.Mode = 'update'; $i++ }
      '^(-Uninstall|--uninstall)$' { $opts.Mode = 'uninstall'; $i++ }
      '^(-NodeMode|--node-mode)$' { $opts.Mode = 'node'; $i++ }
      '^(-Pair|--pair)$' { $opts.Mode = 'node'; $opts.Pair = $true; $i++ }
      '^-NodeStop$' { $opts.Mode = 'node-stop'; $i++ }
      '^(-NodeUpdate|--node-update)$' { $opts.Mode = 'node-update'; $i++ }
      '^(-NodeUninstall|--node-uninstall)$' { $opts.Mode = 'node-uninstall'; $i++ }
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
        $opts.Mode = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-StRoot|--st-root)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $opts.StRoot = [string]$RawArgs[$i + 1]; $i += 2
      }
      '^(-Port|--port|-NodePort|--node-port)$' {
        if ($i + 1 -ge $RawArgs.Count) { throw "Missing value for $tok" }
        $value = [string]$RawArgs[$i + 1]
        if ($tok -match 'Node-?Port' -and ($value -notmatch '^\d+$' -or [double]$value -gt 65535 -or [int]$value -lt 1)) {
          throw (Format-Msg $script:M.port_err @($value))
        }
        $opts.Port = [int]$value; $i += 2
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
      default { $i++ }
    }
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
  $DefaultInstallDir = Join-Path $env:USERPROFILE 'antigravity-tavern-plugin'
  $InstallDir = if ($ExplicitInstallDir) { $ExplicitInstallDir } else { $DefaultInstallDir }

  $Mode = $opts.Mode
  if (-not $Mode) { $Mode = $env:AGY_TAVERN_MODE }

  $StRoot = $opts.StRoot
  if (-not $StRoot) { $StRoot = $env:AGY_TAVERN_ST_ROOT }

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

  $selectedMode = if ($Mode) { $Mode.Trim().ToLowerInvariant() } else { '' }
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
        '2' { $selectedMode = 'external' }
        '3' { $selectedMode = 'desktop' }
        '4' {
          if (Test-ExistingRemoteNode -InstallDir $InstallDir) {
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
      if ($selectedMode -in @('cli', 'external')) {
        $opts.ClientMode = Resolve-ClientMode -ExplicitMode $opts.ClientMode -Prompt $true
      }
    }
  }
  if ($selectedMode -notin @('desktop', 'cli', 'external', 'update', 'uninstall', 'node', 'node-update', 'node-stop', 'node-uninstall')) {
    throw (Format-Msg $script:M.mode_err @($selectedMode))
  }

  $interactive = -not $NonInteractiveFlag -and -not [Console]::IsInputRedirected -and -not [Console]::IsOutputRedirected
  if ($selectedMode -like 'node*') {
    $InstallDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($InstallDir)
  }
  if ($opts.Pair) {
    $nodePort = if ($Port -gt 0) { $Port } else { 0 }
    $uri = Invoke-NodePair -InstallDir $InstallDir -NodePort $nodePort -Endpoint $opts.PublicEndpoint -NodeName $opts.NodeName
    Show-NodePair -Uri $uri -Interactive $interactive
    return
  }

  if ($selectedMode -eq 'node-update') {
    Ensure-NodeJs
    Ensure-Git
    Update-RemoteNode -RepoDir $InstallDir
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
      if (Test-Path -LiteralPath $startupFile) { Remove-Item -LiteralPath $startupFile -Force }
    }
    foreach ($dir in @($InstallDir, (Get-NodeDesktopDir))) {
      if (-not $dir) { continue }
      foreach ($name in @($script:M.bat_name_node, $script:M.bat_stop_node)) {
        $p = Join-Path $dir $name
        if (Test-Path -LiteralPath $p -PathType Leaf) { Remove-Item -LiteralPath $p -Force }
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
      Try-AddNodeFirewallRule -NodePort $nodePort -NonInteractiveFlag $NonInteractiveFlag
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
    $setup = "powershell.exe -File '" + (Join-Path $InstallDir 'scripts\setup-windows.ps1').Replace("'", "''") + "'"
    Write-Host (Format-Msg $script:M.node_commands @($setup, " -InstallDir $quotedDir"))
    Write-Host (Format-Msg $script:M.node_boot_hint @((Get-NodeStartupPath)))
    return
  }

  if ($selectedMode -eq 'update') {
    Invoke-AgyTavernUpdate -ExplicitInstallDir $ExplicitInstallDir -DefaultInstallDir $DefaultInstallDir -ExplicitStRoot $StRoot -NonInteractiveFlag $NonInteractiveFlag -ClientMode $opts.ClientMode
    return
  }

  Write-Step (Format-Msg $script:M.mode_summary @($selectedMode, $InstallDir))

  if ($selectedMode -eq 'uninstall') {
    Invoke-AgyTavernUninstall -InstallDir $InstallDir -ExplicitStRoot $StRoot -NonInteractiveFlag $NonInteractiveFlag
    return
  }

  $resolvedStRoot = ''
  $enableServerPluginsConsent = ''
  if ($selectedMode -eq 'external') {
    $resolvedStRoot = Resolve-ExternalStRoot -ExplicitRoot $StRoot -NonInteractiveFlag $NonInteractiveFlag
    $enableServerPluginsConsent = Confirm-ExternalEnableServerPlugins -StRoot $resolvedStRoot -NonInteractiveFlag $NonInteractiveFlag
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
  }

  if ($selectedMode -eq 'desktop' -and -not (Test-AntigravityDesktopInstalled)) {
    Write-WarnLine $script:M.desktop_missing_1
    Write-WarnLine $script:M.desktop_missing_2
  }

  if (Test-Path -LiteralPath (Join-Path $InstallDir '.git')) {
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

    if ($batName) {
      $repoBat = Join-Path $InstallDir $batName
      Write-LauncherBat -TargetPath $repoBat -RepoDir $InstallDir -CustomPort $Port
      Write-Ok (Format-Msg $script:M.bat_repo_ok @($repoBat))

      $desktopDir = [Environment]::GetFolderPath('Desktop')
      if ($desktopDir -and (Test-Path -LiteralPath $desktopDir)) {
        $desktopBat = Join-Path $desktopDir $batName
        Write-LauncherBat -TargetPath $desktopBat -RepoDir $InstallDir -CustomPort $Port
        Write-Ok (Format-Msg $script:M.bat_desktop_ok @($desktopBat))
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
  $entryOpts = Parse-SetupArgs -RawArgs $args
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
