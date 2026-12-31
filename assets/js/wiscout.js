(function () {
  // Load KaTeX locally when the first equation section approaches the viewport.
  var assetBase = new URL('../math/', document.currentScript.src);
  var mathTrigger = document.getElementById('method-visual');
  if (mathTrigger) {
    var mathObserver = new IntersectionObserver(function (entries) {
      if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
      mathObserver.disconnect();
      var css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = new URL('katex.min.css', assetBase);
      document.head.append(css);
      var core = document.createElement('script');
      core.src = new URL('katex.min.js', assetBase);
      core.onload = function () {
        var render = document.createElement('script');
        render.src = new URL('auto-render.min.js', assetBase);
        render.onload = function () {
          window.renderMathInElement(document.body, {
            delimiters: [
              { left: '$$', right: '$$', display: true },
              { left: '$', right: '$', display: false }
            ],
            throwOnError: false
          });
        };
        document.head.append(render);
      };
      document.head.append(core);
    }, { rootMargin: '320px' });
    mathObserver.observe(mathTrigger);
  }

  // BibTeX copy button
  var copyBtn = document.getElementById('wiscout-copy-bibtex');
  var bibBlock = document.getElementById('wiscout-bibtex');
  if (copyBtn && bibBlock) {
    copyBtn.addEventListener('click', function () {
      var text = bibBlock.innerText || bibBlock.textContent || '';
      function done(ok) {
        var prev = copyBtn.textContent;
        copyBtn.textContent = ok ? 'Copied' : 'Failed';
        window.setTimeout(function () { copyBtn.textContent = prev; }, 1400);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }).catch(function () { done(false); });
      } else {
        var ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try { done(document.execCommand('copy')); } catch (e) { done(false); }
        document.body.removeChild(ta);
      }
    });
  }

  // Shared animation helpers
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var motionRate = reduceMotion ? 0.45 : 1;

  var jobs = [];
  function schedule(fn) { jobs.push(fn); }
  var overview = document.getElementById('overview');
  var visible = false;
  var rafId = null;
  var lastTime = 0;

  function loop(now) {
    rafId = null;
    if (!visible || document.hidden) return;
    if (now - lastTime >= 33) {
      var effective = reduceMotion ? performance.now() + 4500 : now;
      for (var i = 0; i < jobs.length; i++) jobs[i](effective);
      lastTime = now;
    }
    if (!reduceMotion) rafId = requestAnimationFrame(loop);
  }

  function resume() {
    if (visible && !document.hidden && rafId === null) rafId = requestAnimationFrame(loop);
  }

  if (overview) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (!visible && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      resume();
    }).observe(overview);
    document.addEventListener('visibilitychange', resume);
  }

  // =========================================================
  // 01 Physically Faithful 2D Occupancy-Grid Walkthrough
  // =========================================================
  (function occupancyAnim() {
    var gridG = document.getElementById('ws-occ-grid');
    var person = document.getElementById('ws-person');
    var cone = document.getElementById('ws-fov');
    var trail = document.getElementById('ws-trail');
    var frontier = document.getElementById('ws-frontier');
    var apPulse = document.getElementById('ws-ap-pulse');
    var apPulse2 = document.getElementById('ws-ap-pulse2');
    var scaleBar = document.getElementById('ws-scale-bar');
    if (!gridG || !person) return;

    var NS = 'http://www.w3.org/2000/svg';
    // Simple, clean asymmetric 18 x 11 floorplan (corridor + 2 unequal top rooms + 1 bottom alcove + right wing)
    var map = [
      [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
      [1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,1],
      [1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,1],
      [1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,1],
      [1,1,0,1,1,1,1,1,1,0,1,1,1,1,0,1,1,1],
      [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
      [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
      [1,1,1,1,1,1,0,1,1,1,1,1,1,1,0,1,1,1],
      [1,1,1,1,1,0,0,0,0,0,0,1,1,0,0,0,0,1],
      [1,1,1,1,1,0,0,0,0,0,0,1,1,0,0,0,0,1],
      [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
    ];
    var rows = map.length;
    var cols = map[0].length;
    var gx = 48, gy = 60, cw = 18, ch = 18;

    function cellCenter(c, r) {
      return [gx + (c + 0.5) * cw, gy + (r + 0.5) * ch];
    }

    // Natural human walkthrough entering rooms via doorways (no pinched loops, clears every wall)
    var wpGrid = [
      [1.3, 5.7], [2.1, 5.1], [2.2, 4.0],
      // Walk into top-left room
      [1.9, 2.5], [3.6, 1.9], [4.5, 3.1], [2.3, 3.3], [2.1, 4.2],
      // Drift down main corridor with natural zigzag
      [2.2, 5.4], [3.3, 6.0], [4.5, 5.2], [5.7, 5.9],
      // Step into bottom alcove
      [6.2, 7.1], [5.6, 8.6], [7.9, 8.8], [9.6, 8.4], [6.1, 8.0], [6.2, 6.8],
      // Continue corridor zigzag toward top-center room
      [6.6, 5.6], [7.9, 5.2], [8.9, 5.8], [9.1, 4.1],
      // Explore top-center room
      [8.0, 2.5], [9.9, 1.8], [10.9, 3.0], [9.2, 3.4], [9.1, 4.3],
      // Head along corridor toward unexplored right wing
      [9.5, 5.6], [10.6, 6.1], [11.8, 5.3], [12.9, 5.9]
    ];
    var waypoints = wpGrid.map(function (pt) {
      return [gx + (pt[0] + 0.5) * cw, gy + (pt[1] + 0.5) * ch];
    });

    // Simple 2D grid line-of-sight check so walls block camera visibility!
    function hasLOS(ax, ay, bx, by) {
      var dist = Math.hypot(bx - ax, by - ay);
      var steps = Math.max(2, Math.ceil(dist / 4));
      for (var s = 1; s < steps; s++) {
        var u = s / steps;
        var px = lerp(ax, bx, u);
        var py = lerp(ay, by, u);
        var cc = Math.floor((px - gx) / cw);
        var rr = Math.floor((py - gy) / ch);
        if (cc < 0 || cc >= cols || rr < 0 || rr >= rows) return false;
        if (map[rr][cc] === 1) return false;
      }
      return true;
    }

    // Precompute the earliest path parameter u in [0, 1] at which each cell becomes
    // visible through real line-of-sight (with a wide viewing range for the room).
    function polylineLength(pts) {
      var len = 0;
      for (var i = 1; i < pts.length; i++) {
        len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      }
      return len;
    }
    var totalLen = polylineLength(waypoints);

    function samplePath(u) {
      var target = clamp(u, 0, 1) * totalLen;
      var acc = 0;
      for (var i = 1; i < waypoints.length; i++) {
        var seg = Math.hypot(waypoints[i][0] - waypoints[i - 1][0], waypoints[i][1] - waypoints[i - 1][1]);
        if (acc + seg >= target || i === waypoints.length - 1) {
          var t = seg > 0 ? (target - acc) / seg : 0;
          var x = lerp(waypoints[i - 1][0], waypoints[i][0], t);
          var y = lerp(waypoints[i - 1][1], waypoints[i][1], t);
          var ang = Math.atan2(waypoints[i][1] - waypoints[i - 1][1], waypoints[i][0] - waypoints[i - 1][0]);
          return { x: x, y: y, ang: ang };
        }
        acc += seg;
      }
      return { x: waypoints[0][0], y: waypoints[0][1], ang: 0 };
    }

    function buildSubpath(u) {
      var target = clamp(u, 0, 1) * totalLen;
      var d = 'M' + waypoints[0][0].toFixed(1) + ',' + waypoints[0][1].toFixed(1);
      var acc = 0;
      for (var i = 1; i < waypoints.length; i++) {
        var seg = Math.hypot(waypoints[i][0] - waypoints[i - 1][0], waypoints[i][1] - waypoints[i - 1][1]);
        if (acc + seg <= target) {
          d += ' L' + waypoints[i][0].toFixed(1) + ',' + waypoints[i][1].toFixed(1);
          acc += seg;
        } else {
          var t = seg > 0 ? (target - acc) / seg : 0;
          d += ' L' + lerp(waypoints[i - 1][0], waypoints[i][0], t).toFixed(1) + ',' + lerp(waypoints[i - 1][1], waypoints[i][1], t).toFixed(1);
          break;
        }
      }
      return d;
    }

    var sampleCount = 72;
    var pathSamples = [];
    for (var s = 0; s <= sampleCount; s++) {
      var u = s / sampleCount;
      pathSamples.push({ u: u, p: samplePath(u) });
    }

    var cells = [];
    var visRange = 78; // ~4.3 cells sensing radius
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var rect = document.createElementNS(NS, 'rect');
        rect.setAttribute('x', gx + c * cw + 0.6);
        rect.setAttribute('y', gy + r * ch + 0.6);
        rect.setAttribute('width', cw - 1.2);
        rect.setAttribute('height', ch - 1.2);
        rect.setAttribute('rx', 1.5);
        rect.setAttribute('stroke', '#281d38');
        rect.setAttribute('stroke-width', '0.5');
        rect.setAttribute('fill', '#140e1f');
        gridG.appendChild(rect);

        var center = cellCenter(c, r);
        var isWall = map[r][c] === 1;
        var seenAt = 2.0; // never seen if > 1
        for (var si = 0; si < pathSamples.length; si++) {
          var sp = pathSamples[si].p;
          var dist = Math.hypot(center[0] - sp.x, center[1] - sp.y);
          if (dist > visRange) continue;
          // For wall cells, test LOS to a point slightly shifted toward the camera
          var tx = center[0], ty = center[1];
          if (isWall && dist > 1) {
            tx = lerp(center[0], sp.x, 10 / dist);
            ty = lerp(center[1], sp.y, 10 / dist);
          }
          if (hasLOS(sp.x, sp.y, tx, ty)) {
            seenAt = pathSamples[si].u;
            break;
          }
        }
        cells.push({ el: rect, c: c, r: r, isWall: isWall, seenAt: seenAt });
      }
    }

    var t0 = performance.now();
    schedule(function (now) {
      var t = ((now - t0) / 1000) * motionRate;
      var cycle = (t % 11.5) / 11.5;
      var prog = reduceMotion ? 0.92 : (cycle < 0.84 ? smoothstep(cycle / 0.84) : 1);
      var fade = reduceMotion ? 1 : (cycle > 0.93 ? 1 - smoothstep((cycle - 0.93) / 0.07) : 1);

      for (var i = 0; i < cells.length; i++) {
        var cell = cells[i];
        var revealed = cell.seenAt <= prog;
        if (revealed) {
          var age = clamp((prog - cell.seenAt) / 0.08, 0, 1);
          if (cell.isWall) {
            cell.el.setAttribute('fill', '#9a6be0');
            cell.el.setAttribute('fill-opacity', ((0.55 + 0.4 * age) * fade).toFixed(2));
            cell.el.setAttribute('stroke', '#d7baff');
            cell.el.setAttribute('stroke-opacity', (0.65 * fade).toFixed(2));
          } else {
            cell.el.setAttribute('fill', '#342254');
            cell.el.setAttribute('fill-opacity', ((0.55 + 0.4 * age) * fade).toFixed(2));
            cell.el.setAttribute('stroke', '#4d3573');
            cell.el.setAttribute('stroke-opacity', (0.65 * fade).toFixed(2));
          }
        } else {
          // Unknown cell (unobserved behind walls or not yet entered)
          cell.el.setAttribute('fill', '#160f22');
          cell.el.setAttribute('fill-opacity', (0.9 * fade).toFixed(2));
          cell.el.setAttribute('stroke', '#241a35');
          cell.el.setAttribute('stroke-opacity', (0.55 * fade).toFixed(2));
        }
      }

      var pos = samplePath(prog);
      // Strictly upright, vertical smartphone with zero tilt or flipping
      person.setAttribute('transform', 'translate(' + pos.x.toFixed(1) + ',' + pos.y.toFixed(1) + ')');
      person.setAttribute('opacity', fade);

      if (cone) {
        var len = 34;
        var a1 = pos.ang - 0.5;
        var a2 = pos.ang + 0.5;
        var p1x = pos.x + Math.cos(a1) * len;
        var p1y = pos.y + Math.sin(a1) * len;
        var p2x = pos.x + Math.cos(a2) * len;
        var p2y = pos.y + Math.sin(a2) * len;
        cone.setAttribute('d', 'M' + pos.x.toFixed(1) + ',' + pos.y.toFixed(1) + ' L' + p1x.toFixed(1) + ',' + p1y.toFixed(1) + ' A' + len + ',' + len + ' 0 0,1 ' + p2x.toFixed(1) + ',' + p2y.toFixed(1) + ' Z');
        cone.setAttribute('opacity', (0.45 * fade).toFixed(2));
      }

      if (trail) {
        trail.setAttribute('d', buildSubpath(prog));
        trail.setAttribute('opacity', (0.92 * fade).toFixed(2));
      }

      if (apPulse) {
        var rp = (t * 0.55) % 1;
        apPulse.setAttribute('r', (5 + rp * 26).toFixed(1));
        apPulse.setAttribute('opacity', ((1 - rp) * 0.65 * fade).toFixed(2));
      }
      if (apPulse2) {
        var rp2 = (t * 0.55 + 0.5) % 1;
        apPulse2.setAttribute('r', (5 + rp2 * 26).toFixed(1));
        apPulse2.setAttribute('opacity', ((1 - rp2) * 0.6 * fade).toFixed(2));
      }

      if (frontier) {
        // Highlight unvisited doorway frontier on the clean simplified floorplan
        var fp = cellCenter(14, 4);
        if (prog < 0.25) fp = cellCenter(2, 4);
        else if (prog < 0.65) fp = cellCenter(9, 4);
        frontier.setAttribute('cx', fp[0]);
        frontier.setAttribute('cy', fp[1]);
        frontier.setAttribute('opacity', ((0.5 + 0.5 * Math.sin(t * 4.5)) * fade).toFixed(2));
      }

      if (scaleBar) scaleBar.setAttribute('opacity', fade);
    });
  })();

  // =========================================================
  // 02 3D L-Corner Multi-Ray Reflection, Scattering & Occlusion
  // =========================================================
  (function radioTwinAnim() {
    var ap = document.getElementById('ws-rt-ap');
    var losRay = document.getElementById('ws-rt-los');
    var bounceA = document.getElementById('ws-rt-b1a');
    var bounceB = document.getElementById('ws-rt-b1b');
    var bounce2A = document.getElementById('ws-rt-b2a');
    var bounce2B = document.getElementById('ws-rt-b2b');
    var bounce3A = document.getElementById('ws-rt-b3a');
    var bounce3B = document.getElementById('ws-rt-b3b');
    var hitDot = document.getElementById('ws-rt-hit');
    var hitDot2 = document.getElementById('ws-rt-hit2');
    var hitDot3 = document.getElementById('ws-rt-hit3');
    var lobe = document.getElementById('ws-rt-lobe');
    var scatterG = document.getElementById('ws-rt-scatter');
    var blockRay = document.getElementById('ws-rt-blk');
    var blockMark = document.getElementById('ws-rt-x');
    var pktLos = document.getElementById('ws-rt-pkt1');
    var pktBounce = document.getElementById('ws-rt-pkt2');
    var pktBounce2 = document.getElementById('ws-rt-pkt3');
    var bsdfPulse = document.getElementById('ws-rt-bsdf');
    if (!ap || !losRay) return;

    function moveBouncePkt(el, ax, ay, hx, hy, bx, by, phase) {
      if (!el) return;
      if (phase < 0.5) {
        var u1 = phase / 0.5;
        el.setAttribute('cx', lerp(ax, hx, u1).toFixed(1));
        el.setAttribute('cy', lerp(ay, hy, u1).toFixed(1));
      } else {
        var u2 = (phase - 0.5) / 0.5;
        el.setAttribute('cx', lerp(hx, bx, u2).toFixed(1));
        el.setAttribute('cy', lerp(hy, by, u2).toFixed(1));
      }
      el.setAttribute('opacity', '0.95');
    }

    var t0 = performance.now();
    schedule(function (now) {
      var t = ((now - t0) / 1000) * motionRate;
      var uAp = reduceMotion ? 0.45 : (0.5 + 0.5 * Math.sin(t * 0.45));
      var apX = lerp(96, 152, uAp);
      var apY = lerp(146, 114, uAp);
      ap.setAttribute('transform', 'translate(' + apX.toFixed(1) + ',' + apY.toFixed(1) + ')');

      var ueX = 296, ueY = 188;
      // 3 distinct reflection hit points across left-back & right-back 3D walls
      var h1x = lerp(226, 254, uAp), h1y = lerp(100, 112, uAp);
      var h2x = lerp(144, 168, uAp), h2y = lerp(84, 78, uAp);
      var h3x = lerp(304, 324, uAp), h3y = lerp(118, 128, uAp);

      bounceA.setAttribute('x1', apX.toFixed(1)); bounceA.setAttribute('y1', apY.toFixed(1));
      bounceA.setAttribute('x2', h1x.toFixed(1)); bounceA.setAttribute('y2', h1y.toFixed(1));
      bounceB.setAttribute('x1', h1x.toFixed(1)); bounceB.setAttribute('y1', h1y.toFixed(1));
      bounceB.setAttribute('x2', ueX); bounceB.setAttribute('y2', ueY);
      hitDot.setAttribute('cx', h1x.toFixed(1)); hitDot.setAttribute('cy', h1y.toFixed(1));
      hitDot.setAttribute('r', (3.8 + 1.1 * Math.sin(t * 3.4)).toFixed(1));

      if (bounce2A && bounce2B && hitDot2) {
        bounce2A.setAttribute('x1', apX.toFixed(1)); bounce2A.setAttribute('y1', apY.toFixed(1));
        bounce2A.setAttribute('x2', h2x.toFixed(1)); bounce2A.setAttribute('y2', h2y.toFixed(1));
        bounce2B.setAttribute('x1', h2x.toFixed(1)); bounce2B.setAttribute('y1', h2y.toFixed(1));
        bounce2B.setAttribute('x2', ueX); bounce2B.setAttribute('y2', ueY);
        hitDot2.setAttribute('cx', h2x.toFixed(1)); hitDot2.setAttribute('cy', h2y.toFixed(1));
      }
      if (bounce3A && bounce3B && hitDot3) {
        bounce3A.setAttribute('x1', apX.toFixed(1)); bounce3A.setAttribute('y1', apY.toFixed(1));
        bounce3A.setAttribute('x2', h3x.toFixed(1)); bounce3A.setAttribute('y2', h3y.toFixed(1));
        bounce3B.setAttribute('x1', h3x.toFixed(1)); bounce3B.setAttribute('y1', h3y.toFixed(1));
        bounce3B.setAttribute('x2', ueX); bounce3B.setAttribute('y2', ueY);
        hitDot3.setAttribute('cx', h3x.toFixed(1)); hitDot3.setAttribute('cy', h3y.toFixed(1));
      }

      if (lobe) {
        lobe.setAttribute('cx', h1x.toFixed(1));
        lobe.setAttribute('cy', (h1y + 8).toFixed(1));
      }
      if (scatterG) {
        var lines = scatterG.querySelectorAll('line');
        var offsets = [[18, 28], [36, 22], [4, 34], [-16, 26]];
        for (var li = 0; li < lines.length && li < offsets.length; li++) {
          lines[li].setAttribute('x1', h1x.toFixed(1));
          lines[li].setAttribute('y1', h1y.toFixed(1));
          lines[li].setAttribute('x2', (h1x + offsets[li][0]).toFixed(1));
          lines[li].setAttribute('y2', (h1y + offsets[li][1]).toFixed(1));
        }
        scatterG.setAttribute('opacity', (0.62 + 0.25 * Math.sin(t * 2.4)).toFixed(2));
      }

      var occluded = uAp < 0.58;
      if (occluded) {
        losRay.setAttribute('opacity', '0');
        pktLos.setAttribute('opacity', '0');
        var blkX = lerp(212, 224, uAp);
        var blkY = lerp(166, 158, uAp);
        blockRay.setAttribute('x1', apX.toFixed(1)); blockRay.setAttribute('y1', apY.toFixed(1));
        blockRay.setAttribute('x2', blkX.toFixed(1)); blockRay.setAttribute('y2', blkY.toFixed(1));
        blockRay.setAttribute('opacity', '0.9');
        blockMark.setAttribute('transform', 'translate(' + blkX.toFixed(1) + ',' + blkY.toFixed(1) + ')');
        blockMark.setAttribute('opacity', '0.95');
      } else {
        blockRay.setAttribute('opacity', '0');
        blockMark.setAttribute('opacity', '0');
        losRay.setAttribute('x1', apX.toFixed(1)); losRay.setAttribute('y1', apY.toFixed(1));
        losRay.setAttribute('x2', ueX); losRay.setAttribute('y2', ueY);
        losRay.setAttribute('opacity', '0.88');
        var p1 = (t * 0.44) % 1;
        pktLos.setAttribute('cx', lerp(apX, ueX, p1).toFixed(1));
        pktLos.setAttribute('cy', lerp(apY, ueY, p1).toFixed(1));
        pktLos.setAttribute('opacity', '0.95');
      }

      moveBouncePkt(pktBounce, apX, apY, h1x, h1y, ueX, ueY, (t * 0.34 + 0.25) % 1);
      moveBouncePkt(pktBounce2, apX, apY, h2x, h2y, ueX, ueY, (t * 0.29 + 0.65) % 1);

      if (bsdfPulse) {
        bsdfPulse.setAttribute('stroke-width', (1.2 + 0.7 * (0.5 + 0.5 * Math.sin(t * 2.8))).toFixed(2));
      }
    });
  })();

  // =========================================================
  // 03 Synchronized Discrete Iterations: Black-Box Search vs. WiScout (Ours)
  // Both advance 1 step per iteration tick. Black-Box jumps wildly then tapers
  // to ~0.86 at Iter 12; WiScout takes short directed zigzag steps and locks at 0.99 by Iter 5.
  // =========================================================
  (function planningAnim() {
    var bbAp1 = document.getElementById('ws-bb-ap1');
    var bbAp2 = document.getElementById('ws-bb-ap2');
    var bbG1 = document.getElementById('ws-bb-glow1');
    var bbG2 = document.getElementById('ws-bb-glow2');
    var bbTrail1 = document.getElementById('ws-bb-trail1');
    var bbTrail2 = document.getElementById('ws-bb-trail2');
    var bbDot = document.getElementById('ws-cv-bb-dot');

    var plAp1 = document.getElementById('ws-pl-ap1');
    var plAp2 = document.getElementById('ws-pl-ap2');
    var plG1 = document.getElementById('ws-pl-glow1');
    var plG2 = document.getElementById('ws-pl-glow2');
    var wsTrail1 = document.getElementById('ws-ws-trail1');
    var wsTrail2 = document.getElementById('ws-ws-trail2');
    var plDot = document.getElementById('ws-cv-ws-dot');
    var timeLabel = document.getElementById('ws-cv-time');
    var cursorLine = document.getElementById('ws-cv-cursor');
    var bbScoreLbl = document.getElementById('ws-bb-score');
    var wsScoreLbl = document.getElementById('ws-ws-score');
    var bbCh = document.getElementById('ws-bb-ch');
    var wsCh = document.getElementById('ws-ws-ch');
    if (!bbAp1 || !plAp1) return;

    // 25 states: Iter 0 through Iter 24 inside each 166x138 floorplan
    // WiScout locks at 0.99 by Iter 5; Black-Box Search takes 24 synchronized hops to ~0.86!
    var N = 24;

    // Black-Box Search: 24 exploratory hops (wide -> medium -> local), settling suboptimal at ~0.86
    var bbPath1 = [
      [24, 34], [138, 22], [30, 118], [148, 92], [44, 28], [126, 110],
      [26, 78], [142, 46], [62, 114], [116, 26], [36, 56], [128, 86],
      [50, 96], [108, 42], [42, 44], [96, 82], [48, 72], [86, 48],
      [54, 68], [76, 52], [58, 65], [70, 56], [61, 62], [65, 59], [63, 61]
    ];
    var bbPath2 = [
      [58, 38], [144, 24], [32, 108], [150, 74], [92, 120], [148, 42],
      [40, 74], [134, 114], [78, 30], [146, 86], [56, 112], [124, 48],
      [82, 106], [142, 68], [94, 62], [132, 112], [102, 86], [138, 106],
      [108, 94], [130, 108], [114, 92], [124, 102], [117, 94], [121, 98], [119, 96]
    ];
    var bbScores = [
      0.34, 0.43, 0.38, 0.51, 0.45, 0.55,
      0.49, 0.60, 0.54, 0.63, 0.59, 0.66,
      0.64, 0.70, 0.68, 0.73, 0.72, 0.76,
      0.78, 0.80, 0.82, 0.84, 0.85, 0.86, 0.86
    ];

    // WiScout (Ours): short, directed gradient steps with slight zigzag — locked at 0.99 by Iter 5!
    var wsPath1 = [
      [24, 34], [35, 42], [31, 49], [44, 52], [50, 58], [56, 56],
      [56, 56], [56, 56], [56, 56], [56, 56], [56, 56], [56, 56], [56, 56],
      [56, 56], [56, 56], [56, 56], [56, 56], [56, 56], [56, 56], [56, 56],
      [56, 56], [56, 56], [56, 56], [56, 56], [56, 56]
    ];
    var wsPath2 = [
      [58, 38], [78, 49], [72, 62], [96, 74], [110, 90], [128, 102],
      [128, 102], [128, 102], [128, 102], [128, 102], [128, 102], [128, 102], [128, 102],
      [128, 102], [128, 102], [128, 102], [128, 102], [128, 102], [128, 102], [128, 102],
      [128, 102], [128, 102], [128, 102], [128, 102], [128, 102]
    ];
    var wsScores = [
      0.34, 0.58, 0.72, 0.87, 0.95, 0.99,
      0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99,
      0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99,
      0.99, 0.99, 0.99, 0.99, 0.99
    ];

    // Discrete snap-hop synchronized to exact integer iterations
    function sampleIterPoint(arr, iterFloat) {
      var idx = Math.floor(clamp(iterFloat, 0, N));
      if (idx >= N) return arr[N];
      var frac = iterFloat - idx;
      var snap = frac < 0.7 ? 0 : smoothstep((frac - 0.7) / 0.3);
      return [lerp(arr[idx][0], arr[idx + 1][0], snap), lerp(arr[idx][1], arr[idx + 1][1], snap)];
    }

    function buildIterTrail(arr, ox, oy, iterFloat, curPt) {
      var full = Math.floor(clamp(iterFloat, 0, N));
      var d = 'M' + (ox + arr[0][0]) + ',' + (oy + arr[0][1]);
      for (var k = 1; k <= full; k++) {
        d += ' L' + (ox + arr[k][0]) + ',' + (oy + arr[k][1]);
      }
      d += ' L' + curPt[0].toFixed(1) + ',' + curPt[1].toFixed(1);
      return d;
    }

    // Mini convergence chart box: x=44..384, y=242..294
    var cx0 = 44, cx1 = 384, cyTop = 242, cyBot = 294;
    function mapX(it) { return cx0 + (it / N) * (cx1 - cx0); }
    function mapY(s) { return cyBot - ((s - 0.25) / 0.8) * (cyBot - cyTop); }

    // Pre-render exact piecewise-linear iteration curves once
    var wsCurveEl = document.getElementById('ws-cv-ws-line');
    var bbCurveEl = document.getElementById('ws-cv-bb-line');
    if (wsCurveEl && bbCurveEl) {
      var dWs = '', dBb = '';
      for (var k = 0; k <= N; k++) {
        dWs += (k === 0 ? 'M' : ' L') + mapX(k).toFixed(1) + ',' + mapY(wsScores[k]).toFixed(1);
        dBb += (k === 0 ? 'M' : ' L') + mapX(k).toFixed(1) + ',' + mapY(bbScores[k]).toFixed(1);
      }
      wsCurveEl.setAttribute('d', dWs);
      bbCurveEl.setAttribute('d', dBb);
    }

    var t0 = performance.now();
    schedule(function (now) {
      var t = ((now - t0) / 1000) * motionRate;
      var cycle = (t % 10.5) / 10.5;
      var iterF = reduceMotion ? 6.0 : (cycle < 0.84 ? (cycle / 0.84) * N : N);
      var iterInt = Math.min(N, Math.floor(iterF + 0.3));

      // Lockstep sample BOTH methods on the exact same iteration tick
      var b1 = sampleIterPoint(bbPath1, iterF);
      var b2 = sampleIterPoint(bbPath2, iterF);
      var bx1 = 28 + b1[0], by1 = 68 + b1[1];
      var bx2 = 28 + b2[0], by2 = 68 + b2[1];

      var w1 = sampleIterPoint(wsPath1, iterF);
      var w2 = sampleIterPoint(wsPath2, iterF);
      var wx1 = 226 + w1[0], wy1 = 68 + w1[1];
      var wx2 = 226 + w2[0], wy2 = 68 + w2[1];

      bbAp1.setAttribute('transform', 'translate(' + bx1.toFixed(1) + ',' + by1.toFixed(1) + ')');
      bbAp2.setAttribute('transform', 'translate(' + bx2.toFixed(1) + ',' + by2.toFixed(1) + ')');
      bbG1.setAttribute('cx', bx1.toFixed(1)); bbG1.setAttribute('cy', by1.toFixed(1));
      bbG2.setAttribute('cx', bx2.toFixed(1)); bbG2.setAttribute('cy', by2.toFixed(1));
      bbG1.setAttribute('r', lerp(36, 52, iterF / N).toFixed(1));
      bbG2.setAttribute('r', lerp(36, 52, iterF / N).toFixed(1));

      plAp1.setAttribute('transform', 'translate(' + wx1.toFixed(1) + ',' + wy1.toFixed(1) + ')');
      plAp2.setAttribute('transform', 'translate(' + wx2.toFixed(1) + ',' + wy2.toFixed(1) + ')');
      plG1.setAttribute('cx', wx1.toFixed(1)); plG1.setAttribute('cy', wy1.toFixed(1));
      plG2.setAttribute('cx', wx2.toFixed(1)); plG2.setAttribute('cy', wy2.toFixed(1));
      var wsRatio = clamp(iterF / 5, 0, 1);
      plG1.setAttribute('r', lerp(36, 56, wsRatio).toFixed(1));
      plG2.setAttribute('r', lerp(36, 56, wsRatio).toFixed(1));

      if (bbTrail1 && bbTrail2) {
        bbTrail1.setAttribute('d', buildIterTrail(bbPath1, 28, 68, iterF, [bx1, by1]));
        bbTrail2.setAttribute('d', buildIterTrail(bbPath2, 28, 68, iterF, [bx2, by2]));
      }
      if (wsTrail1 && wsTrail2) {
        wsTrail1.setAttribute('d', buildIterTrail(wsPath1, 226, 68, Math.min(iterF, 5), [wx1, wy1]));
        wsTrail2.setAttribute('d', buildIterTrail(wsPath2, 226, 68, Math.min(iterF, 5), [wx2, wy2]));
      }

      var sWs = wsScores[iterInt];
      var sBb = bbScores[iterInt];
      var curX = mapX(iterF);
      if (cursorLine) {
        cursorLine.setAttribute('x1', curX.toFixed(1));
        cursorLine.setAttribute('x2', curX.toFixed(1));
      }
      if (plDot) { plDot.setAttribute('cx', mapX(iterInt).toFixed(1)); plDot.setAttribute('cy', mapY(sWs).toFixed(1)); }
      if (bbDot) { bbDot.setAttribute('cx', mapX(iterInt).toFixed(1)); bbDot.setAttribute('cy', mapY(sBb).toFixed(1)); }
      if (timeLabel) timeLabel.textContent = 'Iter ' + iterInt;
      if (wsScoreLbl) wsScoreLbl.textContent = 'S=' + sWs.toFixed(2);
      if (bbScoreLbl) bbScoreLbl.textContent = 'S=' + sBb.toFixed(2);
      if (wsCh) {
        wsCh.textContent = iterInt >= 3 ? 'Ch 36 · 149' : 'Ch 36 · 36';
        wsCh.setAttribute('fill', iterInt >= 3 ? '#8ee8cf' : '#f29c9c');
      }
      if (bbCh) {
        bbCh.textContent = iterInt >= 16 ? 'Ch 36 · 149' : 'Ch 36 · 36';
        bbCh.setAttribute('fill', iterInt >= 16 ? '#8ee8cf' : '#e8b3a8');
      }
    });
  })();
})();
