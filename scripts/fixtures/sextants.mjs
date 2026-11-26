// Prints every sextant (U+1FB00-1FB3B) and a small colored mosaic, to check block glyph rendering.
const rgb = (r, g, b) => `\x1b[38;2;${r};${g};${b}m`
const reset = '\x1b[0m'
let all = ''
for (let c = 0x1fb00; c <= 0x1fb3b; c++) all += String.fromCodePoint(c)
console.log('sextants: ' + rgb(120, 170, 230) + all + reset)
// Blue tit-ish mosaic: cap, face, yellow belly, made of full blocks, half blocks and sextants
console.log('   ' + rgb(100, 150, 220) + '🬞🬭██🬭🬏' + reset)
console.log('  ' + rgb(100, 150, 220) + '🬦' + rgb(255, 255, 255) + '██' + rgb(20, 20, 40) + '█' + rgb(255, 255, 255) + '██' + rgb(100, 150, 220) + '🬓' + reset)
console.log(' ' + rgb(110, 120, 50) + '🬦██' + rgb(250, 205, 40) + '█████' + reset)
console.log(' ' + rgb(100, 150, 220) + '██' + rgb(250, 205, 40) + '██████🬄' + reset)
console.log(rgb(40, 60, 110) + '🬅🬀  ' + rgb(250, 205, 40) + '🬁🬂🬂🬂🬂' + reset + '  mosaic-done')
