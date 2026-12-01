/* ============================================================
   SHA-256 (синхронная реализация, адаптация общедоступного кода
   geraintluff/sha256, лицензия MIT). Нужна для требования
   «пароль хранится в базе только в виде хэша»: строки пароля
   в «базе» (localStorage) не присутствуют никогда.
   Кириллица кодируется в UTF-8 перед хэшированием.
   ============================================================ */
'use strict';

function sha256(asciiRaw) {
  let ascii = unescape(encodeURIComponent(asciiRaw)); // UTF-8 → байты 0..255
  function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }

  const maxWord = Math.pow(2, 32);
  let i, j;
  const words = [];
  const asciiBitLength = ascii.length * 8;

  // Константы раундов вычисляются один раз и кэшируются на функции.
  // sha256.h — начальные значения H (первые 8 простых чисел).
  const K = sha256.k = sha256.k || [];
  const H = sha256.h = sha256.h || [];
  let primeCounter = K.length;

  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      H[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      K[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while (ascii.length % 64 - 56) ascii += '\x00';

  for (i = 0; i < ascii.length; i++) {
    j = ascii.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << ((3 - i) % 4) * 8;
  }
  words[words.length] = ((asciiBitLength / maxWord) | 0);
  words[words.length] = (asciiBitLength);

  let h = H; // аккумулятор: для первого чанка — начальные значения
  for (j = 0; j < words.length;) {
    const w = words.slice(j, j += 16);
    const oldHash = h;
    h = h.slice(0, 8);

    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = h[0], e = h[4];
      const temp1 = h[7]
        + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
        + ((e & h[5]) ^ ((~e) & h[6]))
        + K[i]
        + (w[i] = (i < 16) ? w[i] : (
          w[i - 16]
          + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
          + w[i - 7]
          + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
        ) | 0);
      const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
        + ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));

      h = [(temp1 + temp2) | 0].concat(h);
      h[4] = (h[4] + temp1) | 0;
    }

    for (i = 0; i < 8; i++) h[i] = (h[i] + oldHash[i]) | 0;
  }

  let out = '';
  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      const b = (h[i] >> (j * 8)) & 255;
      out += ((b < 16) ? 0 : '') + b.toString(16);
    }
  }
  return out;
}
