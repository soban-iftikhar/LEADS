// Geometry of the hero's isometric street (from the LEADS design canvas). Pure numbers -> SVG
// point lists, computed once on the server; the page draws it as inline SVG with CSS animation.

type Pt = [number, number];
const f = (p: Pt[]) => p.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ");

export type Car = { side: string; front: string; top: string; cside: string; cfront: string; ctop: string; w1: string; w2: string };

function isoCar(U: Pt, V: Pt): Car {
  const L = 30, Wd = 15, h0 = 3, hb = 9, cl = 15, cw = 13, hc = 7, co = -3;
  const P = (a: number, b: number, hh: number): Pt => [a * U[0] + b * V[0], a * U[1] + b * V[1] - hh];
  const top = (a0: number, a1: number, b0: number, b1: number, hh: number) => f([P(a0, b0, hh), P(a1, b0, hh), P(a1, b1, hh), P(a0, b1, hh)]);
  const wheel = (a: number) => {
    const p = P(a, Wd / 2, 3.6);
    return `matrix(${U[0]} ${U[1]} 0 1 ${p[0].toFixed(1)} ${p[1].toFixed(1)})`;
  };
  return {
    side: f([P(-L / 2, Wd / 2, h0), P(L / 2, Wd / 2, h0), P(L / 2, Wd / 2, h0 + hb), P(-L / 2, Wd / 2, h0 + hb)]),
    front: f([P(L / 2, -Wd / 2, h0), P(L / 2, Wd / 2, h0), P(L / 2, Wd / 2, h0 + hb), P(L / 2, -Wd / 2, h0 + hb)]),
    top: top(-L / 2, L / 2, -Wd / 2, Wd / 2, h0 + hb),
    cside: f([P(co - cl / 2, cw / 2, h0 + hb), P(co + cl / 2, cw / 2, h0 + hb), P(co + cl / 2 - 2, cw / 2, h0 + hb + hc), P(co - cl / 2 + 1, cw / 2, h0 + hb + hc)]),
    cfront: f([P(co + cl / 2, -cw / 2, h0 + hb), P(co + cl / 2, cw / 2, h0 + hb), P(co + cl / 2 - 2, cw / 2, h0 + hb + hc), P(co + cl / 2 - 2, -cw / 2, h0 + hb + hc)]),
    ctop: top(co - cl / 2 + 1, co + cl / 2 - 2, -cw / 2, cw / 2, h0 + hb + hc),
    w1: wheel(-L * 0.3),
    w2: wheel(L * 0.3),
  };
}

export type Tree = { kind: "tree"; depth: number; x: number; cy: number; r: number; x2: number; cy2: number; r2: number; trunk: string };
export type House = { kind: "house"; id: string; depth: number; rcx: number; rcy: number; left: string; right: string; top: string; par: string; w1: string; w2: string; w3: string; door: string; tkL: string; tkR: string };

export type Scene = { ground: string; slabL: string; slabR: string; roads: string[]; parks: string[]; dash: string; items: (Tree | House)[]; carI: Car; carJ: Car; sale: string[] };

export function buildScene(): Scene {
  const ox = 540, oy = 200, HW = 60, HH = 30, Ni = 7, Nj = 5;
  const tc = (i: number, j: number) => ({ x: ox + (i - j) * HW, y: oy + (i + j + 1) * HH });
  const dia = (c: { x: number; y: number }, a: number, b: number): Pt[] => [[c.x, c.y - b], [c.x + a, c.y], [c.x, c.y + b], [c.x - a, c.y]];
  const gN: Pt = [ox, oy], gE: Pt = [ox + Ni * HW, oy + Ni * HH], gS: Pt = [ox + (Ni - Nj) * HW, oy + (Ni + Nj) * HH], gW: Pt = [ox - Nj * HW, oy + Nj * HH], sl = 26;
  const isRoad = (i: number, j: number) => i === 3 || j === 2;
  const isPark = (i: number, j: number) => (i === 6 && j === 0) || (i === 0 && j === 4) || (i === 6 && j === 4);
  const roads: string[] = [];
  const parks: string[] = [];
  for (let i = 0; i < Ni; i++) for (let j = 0; j < Nj; j++) {
    if (isRoad(i, j)) roads.push(f(dia(tc(i, j), HW, HH)));
    else if (isPark(i, j)) parks.push(f(dia(tc(i, j), HW, HH)));
  }
  const a0 = tc(0, 2), a1 = tc(Ni - 1, 2), b0 = tc(3, 0), b1 = tc(3, Nj - 1);
  const dash = `M${a0.x - HW / 2} ${a0.y - HH / 2}L${a1.x + HW / 2} ${a1.y + HH / 2}M${b0.x + HW / 2} ${b0.y - HH / 2}L${b1.x - HW / 2} ${b1.y + HH / 2}`;

  const items: (Tree | House)[] = [];
  for (let i = 0; i < Ni; i++) for (let j = 0; j < Nj; j++) {
    const c = tc(i, j);
    const depth = i + j + i * 0.01;
    if (isRoad(i, j)) continue;
    if (isPark(i, j)) {
      ([[-22, -6, 17], [20, 2, 15], [0, 13, 12]] as const).forEach(([dx, dy, r], n) => {
        const x = c.x + dx, y = c.y + dy;
        items.push({ kind: "tree", depth: depth + n * 0.001, x, cy: y - 26, r, x2: x + r * 0.35, cy2: y - 31, r2: r * 0.55, trunk: `M${x} ${y}V${y - 16}` });
      });
      continue;
    }
    const H = (i * 3 + j * 5) % 3 === 0 ? 84 : 60, a = 44, b = 22;
    const W: Pt = [c.x - a, c.y], S: Pt = [c.x, c.y + b], E: Pt = [c.x + a, c.y], Nn: Pt = [c.x, c.y - b];
    const up = (p: Pt, hh: number): Pt => [p[0], p[1] - hh];
    const rc: Pt = [c.x, c.y - H];
    const sc = (p: Pt, s: number): Pt => [rc[0] + (p[0] - rc[0]) * s, rc[1] + (p[1] - rc[1]) * s];
    const fp = (A: Pt, B: Pt, t: number, vv: number): Pt => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - vv];
    const quad = (A: Pt, B: Pt, t0: number, t1: number, v0: number, v1: number) => f([fp(A, B, t0, v0), fp(A, B, t1, v0), fp(A, B, t1, v1), fp(A, B, t0, v1)]);
    const roof: Pt[] = [up(Nn, H), up(E, H), up(S, H), up(W, H)];
    const tcn = { x: c.x - 12, y: c.y - H - 6 }, ta = 9, tb = 4.5, th = 14;
    const tW: Pt = [tcn.x - ta, tcn.y], tS: Pt = [tcn.x, tcn.y + tb], tE: Pt = [tcn.x + ta, tcn.y];
    items.push({
      kind: "house",
      id: `${i}-${j}`,
      depth,
      rcx: rc[0],
      rcy: rc[1],
      left: f([W, S, up(S, H), up(W, H)]),
      right: f([S, E, up(E, H), up(S, H)]),
      top: f(roof),
      par: f(roof.map((p) => sc(p, 0.74))),
      w1: quad(W, S, 0.16, 0.42, H * 0.5, H * 0.8),
      w2: quad(W, S, 0.58, 0.84, H * 0.5, H * 0.8),
      w3: quad(S, E, 0.56, 0.84, H * 0.5, H * 0.8),
      door: quad(S, E, 0.14, 0.36, 0, H * 0.44),
      tkL: f([tW, tS, up(tS, th), up(tW, th)]),
      tkR: f([tS, tE, up(tE, th), up(tS, th)]),
    });
  }
  items.sort((p, q) => p.depth - q.depth);
  return {
    ground: f([gN, gE, gS, gW]),
    slabL: f([gW, gS, [gS[0], gS[1] + sl], [gW[0], gW[1] + sl]]),
    slabR: f([gS, gE, [gE[0], gE[1] + sl], [gS[0], gS[1] + sl]]),
    roads,
    parks,
    dash,
    items,
    carI: isoCar([1, 0.5], [-1, 0.5]),
    carJ: isoCar([-1, 0.5], [1, 0.5]),
    // the houses that carry a live listing in the hero
    sale: ["0-1", "5-0", "1-4", "6-3"],
  };
}

/** Where a house's pin sits, in % of the scene box (viewBox 200 70 800 520). */
export const pinAt = (h: House) => ({ x: ((h.rcx - 200) / 800) * 100, y: ((h.rcy - 30 - 70) / 520) * 100 });
