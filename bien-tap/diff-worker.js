// So sánh hai văn bản theo dòng (thuật toán Myers), chạy trong Web Worker để không chặn giao diện.
// Nhận { a, b, maxD } → trả { delA: [số dòng 1-based của A bị khác], insB: [...], d } hoặc { tooMany: true }.
self.onmessage = (e) => {
  const { a, b, maxD = 3000, id } = e.data;
  const A = a.split("\n"), B = b.split("\n");
  // Bỏ phần đầu và cuối giống nhau
  let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let ea = A.length, eb = B.length; while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) { ea--; eb--; }
  // Đổi dòng thành số để so nhanh
  const ids = new Map(), toId = (x) => { let v = ids.get(x); if (v === undefined) { v = ids.size; ids.set(x, v); } return v; };
  const X = Int32Array.from(A.slice(s, ea), toId), Y = Int32Array.from(B.slice(s, eb), toId);
  const N = X.length, M = Y.length, MAX = Math.min(N + M, maxD);
  const off = MAX + 1, V = new Int32Array(2 * MAX + 3), trace = [];
  let D = -1;
  outer: for (let d = 0; d <= MAX; d++) {
    trace.push(V.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && V[off + k - 1] < V[off + k + 1]) ? V[off + k + 1] : V[off + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && X[x] === Y[y]) { x++; y++; }
      V[off + k] = x;
      if (x >= N && y >= M) { D = d; break outer; }
    }
  }
  if (D < 0) { self.postMessage({ id, tooMany: true, total: N + M }); return; }
  // Lần ngược để lấy các dòng xoá (A) và thêm (B)
  const delA = [], insB = [];
  let x = N, y = M;
  for (let d = D; d > 0; d--) {
    const v = trace[d], o = d + 1, k = x - y; // v chứa V[k] cho k ∈ [-d-1, d+1] ở chỉ số k + o
    const down = k === -d || (k !== d && v[o + k - 1] < v[o + k + 1]);
    const pk = down ? k + 1 : k - 1, px = v[o + pk], py = px - pk;
    while (x > px && y > py) { x--; y--; }
    if (down) insB.push(s + py + 1); else delA.push(s + px + 1);
    x = px; y = py;
  }
  self.postMessage({ id, delA: delA.reverse(), insB: insB.reverse(), d: D });
};
