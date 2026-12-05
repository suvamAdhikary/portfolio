// The no-WebGL2 terrain: the same baked height field as zen-terrain.ts, lit on the CPU into a 2D
// canvas. Loaded only when WebGL2 is missing or lost, so devices with WebGL2 never fetch it.
import {
  bakeMaps,
  hash2,
  sstep,
  TAU,
  vnoise,
  type Maps,
  type TDyn,
  type TScene,
  type Terrain,
} from './zen-terrain';

/* ---------------- Canvas 2D: the same height field, lit on the CPU ---------------- */
// Without WebGL2 the garden still bakes the same maps and lights them per pixel (furrows, low sun,
// marched shadows, occlusion, the wall's shade), at a lower resolution, once per layout. Water is
// still; ripples, koi, the lantern's light and lag are drawn over it in 2D.
export function createCpuTerrain(onReady?: () => void): Terrain | null {
  const canvas = document.createElement('canvas'),
    base = document.createElement('canvas'),
    ctx = canvas.getContext('2d'),
    bx = base.getContext('2d');
  if (!ctx || !bx) return null;
  canvas.className = 'zg-gl zg-cpu';
  canvas.setAttribute('aria-hidden', 'true');
  let W = 1,
    H = 1,
    k = 1,
    ow = 1,
    oh = 1,
    scene: TScene | null = null,
    maps: Maps | null = null,
    S: Float32Array | null = null,
    HS = new Float32Array(0),
    HT = HS,
    HN = HS,
    lastShow = 0;
  const sun = (dark: boolean) => {
    const el = dark ? 0.5 : 0.48,
      az = dark ? [0.7, -0.71] : [-0.78, -0.62];
    return [az[0] * Math.cos(el), az[1] * Math.cos(el), Math.sin(el)];
  };
  // bilinear read of a half-resolution field
  const bil = (F: Float32Array, dw: number, dh: number, x: number, y: number) => {
    const fx = Math.min(dw - 1.001, Math.max(0, x - 0.5)),
      fy = Math.min(dh - 1.001, Math.max(0, y - 0.5)),
      x0 = fx | 0,
      y0 = fy | 0,
      ax = fx - x0,
      ay = fy - y0,
      i = y0 * dw + x0;
    return (
      (F[i] * (1 - ax) + F[i + 1] * ax) * (1 - ay) +
      (F[i + dw] * (1 - ax) + F[i + dw + 1] * ax) * ay
    );
  };
  /**
   * Output pixels [x0,x1)×[y0,y1): phase 1 computes heights, phase 2 lights them into the base
   * canvas, 3 does both (heights with a margin, for the normals and furrow shadows).
   */
  function shade(x0: number, y0: number, x1: number, y1: number, phase = 3) {
    if (!scene || !maps || !S) return;
    const s = scene,
      m = maps,
      w = m.w,
      gap = s.gap,
      amp = gap * 0.27,
      L = sun(s.dark),
      ll = Math.hypot(L[0], L[1]),
      ldx = L[0] / ll,
      ldy = L[1] / ll,
      tn = L[2] / ll,
      maxT = Math.min(160, (s.lamp.h * 0.5) / tn),
      sunC = s.dark ? [0.42, 0.5, 0.78] : [1.05, 0.98, 0.86],
      skyC = s.dark ? [0.13, 0.16, 0.3] : [0.5, 0.54, 0.62],
      Hx = L[0],
      Hy = L[1],
      Hz = L[2] + 1,
      hl = Math.hypot(Hx, Hy, Hz),
      dim = s.dark ? 0.3 : 1,
      w0 = s.water[2],
      w1 = s.water[1],
      W0 = [
        (w0[0] * 0.5 + w1[0] * 0.35) * dim,
        (w0[1] * 0.5 + w1[1] * 0.35) * dim,
        (w0[2] * 0.5 + w1[2] * 0.4) * dim,
      ],
      skyR = s.dark ? [0.2, 0.25, 0.44] : [0.62, 0.72, 0.84],
      SS = Math.min(W, H),
      pad = phase === 3 ? Math.ceil(gap * 0.9 * k) + 2 : 0;
    x0 = Math.max(0, x0 | 0);
    y0 = Math.max(0, y0 | 0);
    x1 = Math.min(ow, Math.ceil(x1));
    y1 = Math.min(oh, Math.ceil(y1));
    if (x1 <= x0 || y1 <= y0) return;
    // heights: gravel (with furrows) blended with objects
    const px0 = Math.max(0, x0 - pad),
      py0 = Math.max(0, y0 - pad),
      px1 = Math.min(ow, x1 + pad),
      py1 = Math.min(oh, y1 + pad),
      fur = (d: number) => 0.5 + 0.5 * Math.cos((TAU * d) / gap),
      dk = m.dw / W;
    if (phase & 1)
      for (let ty = py0; ty < py1; ty++)
        for (let tx = px0; tx < px1; tx++) {
          const x = (tx + 0.5) / k,
            y = (ty + 0.5) / k,
            d = bil(m.D, m.dw, m.dh, x * dk, y * dk),
            v = y + Math.sin(x * 0.006 + 1.3) * 2.2 + Math.sin(x * 0.017 + 0.4) * 0.8,
            pwl = gap * 5.45,
            kk = Math.floor(v / pwl),
            hk = hash2(kk, 71),
            u = v - kk * pwl + Math.sin(x * (0.004 + hk * 0.004) + hk * 20) * (0.5 + hk * 0.9),
            hl0 = u > 0 && u < gap * 5 ? fur(u) : 1,
            rr = gap * 3,
            wr = 1 - sstep(rr - gap * 0.3, rr + gap * 0.3, d);
          let hh = hl0 + (fur(d) - hl0) * wr;
          const sd = bil(S, m.dw, m.dh, x * dk, y * dk),
            mu = 1 - sstep(gap * 2.25, gap * 2.7, sd);
          hh = hh + (1 - fur(sd) - hh) * mu;
          const berm = Math.exp(-d / (gap * 0.55)) * 0.55,
            hs =
              (hh - 0.5) * amp +
              berm * amp +
              (vnoise(x * 1.3, y * 1.3) - 0.5) * 0.42 +
              (hash2(Math.floor(x * 1.4), Math.floor(y * 1.4)) - 0.5) * 0.42,
            j = (ty * w + tx) * 4,
            ob = m.Hm[j + 2],
            q = ty * ow + tx;
          HS[q] = hs;
          HN[q] = hh;
          HT[q] = hs + (m.Hm[j] - hs) * ob;
        }
    if (!(phase & 2)) return;
    const img = bx!.createImageData(x1 - x0, y1 - y0),
      D8 = img.data,
      e2 = 2 / k,
      Hm = m.Hm,
      at = (x: number, y: number) => {
        const tx = Math.min(ow - 1, Math.max(0, Math.round(x * k - 0.5))),
          ty = Math.min(oh - 1, Math.max(0, Math.round(y * k - 0.5)));
        return (ty * w + tx) * 4;
      };
    for (let ty = y0; ty < y1; ty++)
      for (let tx = x0; tx < x1; tx++) {
        const x = (tx + 0.5) / k,
          y = (ty + 0.5) / k,
          q = ty * ow + tx,
          j = (ty * w + tx) * 4,
          ob = Hm[j + 2],
          h = HT[q],
          xa = tx > 0 ? q - 1 : q,
          xb = tx < ow - 1 ? q + 1 : q,
          ya = ty > 0 ? q - ow : q,
          yb = ty < oh - 1 ? q + ow : q;
        let nx = -(HT[xb] - HT[xa]) / e2,
          ny = -(HT[yb] - HT[ya]) / e2,
          nz = 1;
        const nl = Math.hypot(nx, ny, nz);
        nx /= nl;
        ny /= nl;
        nz /= nl;
        // shadows marched toward the sun through object heights
        let sh = 1;
        for (let i = 1; i <= 16; i++) {
          const t = Math.pow(i / 16, 1.6) * maxT + 0.6,
            c = at(x + ldx * t, y + ldy * t),
            ry = h + t * tn,
            pen = 0.5 + t * 0.07;
          if (Hm[c + 1] > ry || Hm[c + 2] < 0.35) continue;
          const oc = sstep(-pen, pen, Hm[c] - ry) * sstep(0.35, 0.65, Hm[c + 2]);
          if (1 - oc < sh) sh = 1 - oc;
        }
        // the enclosing wall and the foliage over it
        {
          let t = 1e5;
          if (ldy < -0.01) t = Math.min(t, y / -ldy);
          if (ldx < -0.01) t = Math.min(t, x / -ldx);
          if (ldx > 0.01) t = Math.min(t, (W - x) / ldx);
          const qx = x + ldx * t,
            qy = y + ldy * t,
            fol = sstep(
              0.45,
              0.66,
              vnoise(qx * 0.016, qy * 0.016) * 0.7 + vnoise(x * 0.05, y * 0.05) * 0.3
            ),
            wh = SS * 0.028 + fol * SS * 0.075,
            ry = h + t * tn;
          sh *= 1 - sstep(-SS * 0.01, SS * 0.01, wh - ry) * (0.8 + (0.62 - 0.8) * fol);
        }
        // furrow self-shadow
        if (ob < 0.5)
          for (let i = 1; i <= 2; i++) {
            const t = gap * (0.22 + 0.3 * i),
              sx = Math.min(ow - 1, Math.max(0, Math.round(tx + ldx * t * k))),
              sy = Math.min(oh - 1, Math.max(0, Math.round(ty + ldy * t * k))),
              qq = HS[sy * ow + sx] - (h + t * tn);
            sh = Math.min(sh, 1 - sstep(-0.25, 0.35, qq) * 0.55);
          }
        // occlusion
        let ao = 0;
        for (let i = 0; i < 6; i++) {
          const a = i * 1.047 + 0.4,
            r = i < 3 ? 3 : 7,
            c = at(x + Math.cos(a) * r, y + Math.sin(a) * r),
            hq = Hm[c] * Hm[c + 2];
          ao += Math.min(1, Math.max(0, (hq - h) / r));
        }
        ao = 1 - ao * 0.1;
        ao *= 1 + (0.84 + 0.16 * HN[q] - 1) * (1 - ob);
        // albedo
        const n1 = vnoise(x * 0.045, y * 0.045),
          n2 = vnoise(x * 0.6, y * 0.6),
          n3 = vnoise(x * 0.006 + 3.1, y * 0.006),
          g = hash2(Math.floor(x * 1.4), Math.floor(y * 1.4));
        let sa = (0.9 + 0.1 * n1 + 0.06 * n2 + 0.07 * n3) * (g < 0.12 ? 0.8 : g > 0.9 ? 1.08 : 1);
        const warm = hash2(Math.floor(x * 0.7) + 9, Math.floor(y * 0.7)) > 0.8;
        let ar = s.sand[0] * sa * (warm ? 0.95 : 1),
          ag = s.sand[1] * sa * (warm ? 0.93 : 1),
          ab = s.sand[2] * sa * (warm ? 0.9 : 1);
        ar += (m.Am[j] / 255 - ar) * ob;
        ag += (m.Am[j + 1] / 255 - ag) * ob;
        ab += (m.Am[j + 2] / 255 - ab) * ob;
        if (s.snow && Hm[j] > -0.5) {
          const sn = sstep(0.66, 0.9, nz) * (0.7 + 0.3 * vnoise(x * 0.18, y * 0.18)) * ob;
          ar += (0.93 - ar) * sn;
          ag += (0.95 - ag) * sn;
          ab += (0.98 - ab) * sn;
        }
        const dif = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]) * sh,
          sky = (0.55 + 0.45 * nz) * ao,
          nh = Math.max(0, (nx * Hx + ny * Hy + nz * Hz) / hl),
          sp = Math.pow(nh, 28) * (m.Am[j + 3] / 255) * ob * sh * 0.35;
        sa = 1 + 0.14 * ((x / W - 0.5) * ldx + (y / H - 0.5) * ldy);
        {
          const cx = x / W - 0.5,
            cy = (y / H - 0.5) * 0.85;
          sa *= 1 - 0.16 * sstep(0.38, 0.85, Math.hypot(cx, cy));
        }
        let r = (ar * (sunC[0] * dif + skyC[0] * sky) + sunC[0] * sp) * sa,
          gg = (ag * (sunC[1] * dif + skyC[1] * sky) + sunC[1] * sp) * sa,
          b = (ab * (sunC[2] * dif + skyC[2] * sky) + sunC[2] * sp) * sa;
        // still water: depth-tinted, with a little sky in it
        const wm = m.Fm[j + 3] / 255;
        if (wm > 0.01) {
          const dep = (m.Fm[j + 2] / 255) * 32,
            T0 = Math.exp(-dep * 0.06),
            T1 = Math.exp(-dep * 0.032),
            T2 = Math.exp(-dep * 0.024);
          let wr = r * T0 + W0[0] * (1 - T0),
            wg = gg * T1 + W0[1] * (1 - T1),
            wb = b * T2 + W0[2] * (1 - T2);
          const fr = 0.14 + 0.06 * vnoise(x * 0.05, y * 0.08);
          wr += (skyR[0] - wr) * fr;
          wg += (skyR[1] - wg) * fr;
          wb += (skyR[2] - wb) * fr;
          if (s.snow) {
            const pe = Math.hypot((x - s.pond.x) / s.pond.rx, (y - s.pond.y) / s.pond.ry),
              pin = 1 - sstep(0.97, 1.03, pe),
              ice =
                Math.max(
                  sstep(0.84, 0.96, pe + (vnoise(x * 0.11, y * 0.11) - 0.5) * 0.12),
                  sstep(0.5, 0.85, vnoise(x * 0.011, y * 0.011)) * 0.16
                ) *
                pin *
                0.9,
              il = 0.82 + 0.12 * vnoise(x * 0.12, y * 0.12);
            wr += (0.86 * il * (sunC[0] * 0.5 + skyR[0] * 0.8) - wr) * ice;
            wg += (0.91 * il * (sunC[1] * 0.5 + skyR[1] * 0.8) - wg) * ice;
            wb += (0.95 * il * (sunC[2] * 0.5 + skyR[2] * 0.8) - wb) * ice;
          }
          r += (wr - r) * wm;
          gg += (wg - gg) * wm;
          b += (wb - b) * wm;
        }
        const o = ((ty - y0) * (x1 - x0) + (tx - x0)) * 4;
        D8[o] = r * 255;
        D8[o + 1] = gg * 255;
        D8[o + 2] = b * 255;
        D8[o + 3] = 255;
      }
    bx!.putImageData(img, x0, y0);
    if (ready) ctx!.drawImage(base, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  }
  // the first bake runs in slices so the page stays responsive; the static picture under the
  // canvas shows until it is done
  let job = 0,
    ready = false,
    lastD: TDyn | null = null;
  function bakeAll() {
    const id = ++job;
    ready = false;
    ctx!.clearRect(0, 0, ow, oh);
    let y = 0,
      ph = 1;
    const slice = () => {
      if (id !== job) return;
      const t0 = performance.now();
      while (performance.now() - t0 < 12) {
        const y1 = Math.min(oh, y + 4);
        shade(0, y, ow, y1, ph);
        y = y1;
        if (y >= oh) {
          if (ph === 2) break;
          ph = 2;
          y = 0;
        }
      }
      if (ph < 2 || y < oh) {
        setTimeout(slice, 0);
        return;
      }
      ready = true;
      ctx!.drawImage(base, 0, 0);
      if (lastD) api.frame(lastD, true);
      // first lit frame is on the canvas; the garden can drop the static picture
      onReady?.();
    };
    slice();
  }
  const restore = (r: number[]) => {
    const x0 = Math.max(0, Math.floor(r[0] * k)),
      y0 = Math.max(0, Math.floor(r[1] * k)),
      x1 = Math.min(ow, Math.ceil(r[2] * k)),
      y1 = Math.min(oh, Math.ceil(r[3] * k));
    if (x1 > x0 && y1 > y0)
      ctx!.drawImage(base, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  };
  const lampR = (s: TScene) => s.lamp.h * (s.dark ? 0.75 : 0.55);
  const api: Terrain = {
    canvas,
    resize(w, h, dpr) {
      W = w;
      H = h;
      // about 0.45 Mpx of lit pixels: fast enough to bake in one go on a phone
      k = Math.max(0.5, Math.min(dpr, 1, Math.sqrt(4.5e5 / Math.max(1, w * h))));
      ow = canvas.width = base.width = Math.max(1, Math.ceil(w * k));
      oh = canvas.height = base.height = Math.max(1, Math.ceil(h * k));
    },
    build(s) {
      scene = s;
      maps = bakeMaps(s, k);
      if (!S || S.length !== maps.dw * maps.dh) S = new Float32Array(maps.dw * maps.dh).fill(9999);
      if (HS.length !== ow * oh) {
        HS = new Float32Array(ow * oh);
        HT = new Float32Array(ow * oh);
        HN = new Float32Array(ow * oh);
      }
      bakeAll();
    },
    frame(d, full) {
      lastD = d;
      if (!scene || !ready) return;
      const now = performance.now();
      if (!full && now - lastShow < 40) return;
      lastShow = now;
      const s = scene,
        c = ctx!,
        lr = lampR(s) * 3.5,
        lampOn = d.lamp > 0 && s.dark,
        rects = lampOn
          ? [...s.live, [s.lamp.x - lr, s.lamp.y - lr, s.lamp.x + lr, s.lamp.y + lr]]
          : s.live;
      for (const r of rects) restore(r);
      for (const q of d.down) restore([q.x - q.r, q.y - q.r, q.x + q.r, q.y + q.r]);
      c.setTransform(k, 0, 0, k, 0, 0);
      const P = s.pond;
      // koi under the surface, softened by the water over them
      if (d.koi && d.koi.width > 1) {
        c.save();
        c.beginPath();
        c.ellipse(P.x, P.y, P.rx, P.ry, 0, 0, TAU);
        c.clip();
        c.globalAlpha = 0.8;
        c.drawImage(d.koi, d.koiRect[0], d.koiRect[1], d.koiRect[2], d.koiRect[3]);
        c.globalAlpha = 0.22;
        const w0 = s.water[2];
        c.fillStyle = `rgb(${(w0[0] * 255) | 0},${(w0[1] * 255) | 0},${(w0[2] * 255) | 0})`;
        c.fill();
        c.restore();
      }
      // rings spreading on the water
      c.lineWidth = 1;
      for (const r of d.rip) {
        c.strokeStyle = s.dark
          ? `rgba(200,215,255,${r.a * 0.3})`
          : `rgba(255,255,255,${r.a * 0.45})`;
        c.beginPath();
        c.arc(r.x, r.y, Math.max(0.5, r.r), 0, TAU);
        c.stroke();
      }
      // lag: the gravel round the ring darkens as the overflow soaks in, and the
      // water in the ring gets busier — the same cue as the WebGL pass, in 2D
      if (d.lag > 0) {
        const lg = Math.sqrt(d.lag),
          rx = s.ring.x,
          ry = s.ring.y;
        let rout = 0,
          rin = Infinity;
        for (let a = 0; a < TAU; a += 0.15) {
          rout = Math.max(rout, s.ring.rOut(a));
          rin = Math.min(rin, s.ring.rIn(a));
        }
        const R0 = rout * 0.9,
          R1 = rout * (1 + 0.6 * lg) + 10,
          // ~40–50% darker at the rim when lag is full, with a cool wet tint
          gr = c.createRadialGradient(rx, ry, R0, rx, ry, R1);
        gr.addColorStop(0, `rgba(26,34,42,${0.7 * lg})`);
        gr.addColorStop(0.45, `rgba(28,38,48,${0.52 * lg})`);
        gr.addColorStop(1, 'rgba(28,38,48,0)');
        c.globalCompositeOperation = 'multiply';
        c.fillStyle = gr;
        c.beginPath();
        c.arc(rx, ry, R1, 0, TAU);
        c.arc(rx, ry, R0, 0, TAU, true);
        c.fill();
        // uneven tongues of damp, so the stain is not a perfect ring
        for (let i = 0; i < 8; i++) {
          const a = i * 0.79 + 0.2,
            h = hash2((i * 17) | 0, 9),
            rr = rout + (0.4 + h) * 16 * lg,
            blob = c.createRadialGradient(
              rx + Math.cos(a) * rout,
              ry + Math.sin(a) * rout,
              2,
              rx + Math.cos(a) * rout,
              ry + Math.sin(a) * rout,
              rr * 0.45
            );
          blob.addColorStop(0, `rgba(26,34,42,${0.42 * lg * (0.55 + 0.45 * h)})`);
          blob.addColorStop(1, 'rgba(26,34,42,0)');
          c.fillStyle = blob;
          c.fillRect(rx - R1, ry - R1, R1 * 2, R1 * 2);
        }
        // cool wet shift (GL mixes toward (.88,.95,1.04)) and a thin rim sheen
        c.globalCompositeOperation = 'source-over';
        const tint = c.createRadialGradient(rx, ry, R0, rx, ry, R1);
        tint.addColorStop(0, `rgba(200,220,235,${0.16 * lg})`);
        tint.addColorStop(1, 'rgba(200,220,235,0)');
        c.fillStyle = tint;
        c.beginPath();
        c.arc(rx, ry, R1, 0, TAU);
        c.arc(rx, ry, R0, 0, TAU, true);
        c.fill();
        c.globalCompositeOperation = 'lighter';
        const sheen = c.createRadialGradient(rx, ry, rout - 5, rx, ry, rout + 10);
        sheen.addColorStop(0, `rgba(255,244,214,${0.11 * lg})`);
        sheen.addColorStop(1, 'rgba(255,244,214,0)');
        c.fillStyle = sheen;
        c.beginPath();
        c.arc(rx, ry, rout + 10, 0, TAU);
        c.arc(rx, ry, Math.max(1, rout - 6), 0, TAU, true);
        c.fill();
        c.globalCompositeOperation = 'source-over';
        // busier water in the ring (GL raises wave amplitude by sqrt(lag)*2.2)
        c.save();
        c.beginPath();
        for (let a = 0; a <= TAU + 0.05; a += 0.08) {
          const r = s.ring.rOut(a);
          if (a === 0) c.moveTo(rx + Math.cos(a) * r, ry + Math.sin(a) * r);
          else c.lineTo(rx + Math.cos(a) * r, ry + Math.sin(a) * r);
        }
        for (let a = TAU; a >= -0.05; a -= 0.08) {
          const r = s.ring.rIn(a);
          c.lineTo(rx + Math.cos(a) * r, ry + Math.sin(a) * r);
        }
        c.closePath();
        c.clip();
        const t = d.t;
        for (let i = 0; i < 10; i++) {
          const phase = t * (1.1 + i * 0.17) + i * 1.3,
            rr = rin + (rout - rin) * (0.12 + 0.76 * (0.5 + 0.5 * Math.sin(phase))),
            a0 = phase * 0.7 + i,
            span = 0.55 + 0.4 * lg,
            wa = (0.18 + 0.28 * lg) * (0.45 + 0.55 * Math.abs(Math.sin(phase * 1.3)));
          c.strokeStyle = s.dark ? `rgba(200,220,255,${wa})` : `rgba(255,255,255,${wa})`;
          c.lineWidth = 1.1 + lg;
          c.beginPath();
          c.arc(rx, ry, rr, a0, a0 + span);
          c.stroke();
        }
        const travel = Math.max(8, rout - rin);
        for (let i = 0; i < 5; i++) {
          const pr = (t * (14 + i * 3) + i * 18) % travel,
            rad = rin + 4 + pr;
          if (rad > rout - 2) continue;
          const aa = 0.2 * lg * (1 - pr / travel);
          c.strokeStyle = s.dark ? `rgba(190,210,255,${aa})` : `rgba(255,255,255,${aa * 1.15})`;
          c.lineWidth = 1 + 0.4 * lg;
          c.beginPath();
          c.arc(rx, ry, rad, 0, TAU);
          c.stroke();
        }
        c.restore();
      }
      // stones that are down lose their colour
      for (const q of d.down) {
        c.globalCompositeOperation = 'saturation';
        c.fillStyle = `rgba(128,128,128,${0.85 * q.a})`;
        c.beginPath();
        c.arc(q.x, q.y, q.r, 0, TAU);
        c.fill();
        c.globalCompositeOperation = 'source-over';
      }
      // the lantern's light at night
      if (lampOn) {
        const r = lampR(s) * 3,
          gr = c.createRadialGradient(s.lamp.x, s.lamp.y, 0, s.lamp.x, s.lamp.y, r);
        gr.addColorStop(0, `rgba(255,170,80,${0.32 * d.lamp})`);
        gr.addColorStop(1, 'rgba(255,170,80,0)');
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = gr;
        c.fillRect(s.lamp.x - r, s.lamp.y - r, r * 2, r * 2);
        c.globalCompositeOperation = 'source-over';
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
    },
    stroke(a, b) {
      if (!maps || !S || !scene) return;
      const m = maps,
        g = scene.gap * 3,
        dk = m.dw / W,
        x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - g) * dk)),
        y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - g) * dk)),
        x1 = Math.min(m.dw - 1, Math.ceil((Math.max(a.x, b.x) + g) * dk)),
        y1 = Math.min(m.dh - 1, Math.ceil((Math.max(a.y, b.y) + g) * dk)),
        vx = b.x - a.x,
        vy = b.y - a.y,
        l2 = vx * vx + vy * vy || 1;
      if (x1 < x0 || y1 < y0) return;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = (x + 0.5) / dk,
            py = (y + 0.5) / dk,
            u = Math.min(1, Math.max(0, ((px - a.x) * vx + (py - a.y) * vy) / l2)),
            d = Math.hypot(px - a.x - vx * u, py - a.y - vy * u),
            i = y * m.dw + x;
          if (d < S[i]) S[i] = d;
        }
      shade(((x0 - 1) / dk) * k, ((y0 - 1) / dk) * k, ((x1 + 2) / dk) * k, ((y1 + 2) / dk) * k);
      lastShow = 0;
    },
    clearStrokes() {
      if (!maps || !scene) return;
      S = new Float32Array(maps.dw * maps.dh).fill(9999);
      bakeAll();
    },
    destroy() {
      job++;
      canvas.remove();
    },
  };
  return api;
}
