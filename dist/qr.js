// Longer hosted URLs use the bundled variable-version encoder.
function drawLongPassportQR(canvas, url) {
  if (typeof qrcode !== 'function') return false;
  try {
    const qr = qrcode(0,'M');
    qr.addData(url,'Byte');
    qr.make();
    const count = qr.getModuleCount(), scale = 5, quiet = 4;
    canvas.width = canvas.height = (count + quiet * 2) * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = '#000';
    for (let r=0;r<count;r++) for (let c=0;c<count;c++) {
      if (qr.isDark(r,c)) ctx.fillRect((c+quiet)*scale,(r+quiet)*scale,scale,scale);
    }
    return true;
  } catch { return false; }
}

// Offline QR encoder. ISO QR version 6, error correction L, byte mode, mask 0.
// Two Reed-Solomon blocks, each with 68 data and 18 parity codewords.
function drawPassportQR(canvas, url) {
  const input = new TextEncoder().encode(url);
  if (input.length > 134) return false;
  const bits = [];
  function write(value, width) {
    for (let i = width - 1; i >= 0; --i) bits.push((value >>> i) & 1);
  }
  write(4, 4);
  write(input.length, 8);
  input.forEach(b => write(b, 8));
  write(0, 4);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((a, b) => 2 * a + b, 0));
  }
  for (let pad = 0; data.length < 136; pad++) data.push(pad % 2 ? 17 : 236);
  function product(a, b) {
    let result = 0;
    while (b) {
      if (b & 1) result ^= a;
      b >>>= 1;
      a = (a << 1) ^ (a & 128 ? 0x11d : 0);
    }
    return result;
  }
  let divisor = [1];
  for (let n = 0, root = 1; n < 18; ++n, root = product(root, 2)) {
    const row = [...divisor, 0];
    divisor.forEach((v, i) => row[i + 1] ^= product(v, root));
    divisor = row;
  }
  const blocks = [data.slice(0, 68), data.slice(68)].map(block => {
    const check = block.concat(Array(18).fill(0));
    for (let i = 0; i < 68; i++) {
      const factor = check[i];
      divisor.forEach((v, j) => check[i + j] ^= product(factor, v));
    }
    return block.concat(check.slice(68));
  });
  bits.length = 0;
  for (let i = 0; i < 86; i++) blocks.forEach(b => write(b[i], 8));

  const N = 41;
  const grid = Array.from({ length: N }, () => Array(N).fill(null));
  function square(cx, cy, radius, dark) {
    for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
      if (grid[cy + y] && cx + x >= 0 && cx + x < N)
        grid[cy + y][cx + x] = dark(Math.max(Math.abs(x), Math.abs(y)));
    }
  }
  for (let i = 0; i < N; i++) grid[i][6] = grid[6][i] = i % 2 === 0;
  for (const [x, y] of [[3,3],[37,3],[3,37]]) square(x, y, 4, d => d !== 2 && d !== 4);
  square(34, 34, 2, d => d !== 1);
  // Fixed masked format bits for level L and mask 000.
  for (let i = 0; i < 15; i++) {
    const bit = (0x77c4 >>> i) & 1;
    if (i < 8) grid[i < 6 ? i : i + 1][8] = bit;
    else grid[8][i === 8 ? 7 : 14 - i] = bit;
    if (i < 8) grid[8][40 - i] = bit;
    else grid[26 + i][8] = bit;
  }
  grid[33][8] = true;
  let cursor = 0, up = true;
  for (let right = 40; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let j = 0; j < N; ++j) {
      const y = up ? 40 - j : j;
      for (let x = right; x >= right - 1; --x)
        if (grid[y][x] === null) grid[y][x] = (bits[cursor++] || 0) ^ Number((x + y) % 2 === 0);
    }
    up = !up;
  }
  canvas.width = canvas.height = 392;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 392, 392);
  ctx.fillStyle = '#000';
  grid.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) ctx.fillRect((x + 4) * 8, (y + 4) * 8, 8, 8);
  }));
  return true;
}
