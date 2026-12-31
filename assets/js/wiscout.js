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
    if (now - lastTime >= 15) {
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
    var bbRejects = document.getElementById('ws-bb-rejects');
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

    // Matched 60-iter SA (seed=12) & Adam (lr=0.45) exported from 2-wiscout-test/export_card03_eq.py
    // (Equal-width bimodal_score sigma_A=sigma_B=2.2, exact same INIT & 60-iter budget;
    //  SA: 22/60 accepted -> global_A 0.970 (>=0.90 @ Iter 37); Adam -> global_A 0.975 (>=0.90 @ Iter 9))
    var N = 60;

    var bbPath1 = [[24.9, 34.5], [24.6, 6.0], [91.1, 57.5], [86.9, 16.9], [92.4, 52.0], [92.4, 52.0], [75.6, 56.0], [66.5, 80.3], [66.5, 80.3], [59.3, 74.5], [59.3, 74.5], [59.3, 74.5], [59.3, 74.5], [59.3, 74.5], [59.3, 74.5], [59.3, 74.5], [59.3, 74.5], [59.3, 74.5], [59.3, 74.5], [59.3, 74.5], [33.8, 54.0], [33.8, 54.0], [33.8, 54.0], [23.6, 58.9], [23.6, 58.9], [23.6, 58.9], [23.6, 58.9], [23.6, 58.9], [23.6, 58.9], [23.6, 58.9], [26.2, 63.1], [26.2, 63.1], [26.2, 63.1], [33.5, 59.3], [33.5, 59.3], [34.3, 56.7], [32.1, 54.0], [38.2, 45.7], [38.2, 45.7], [38.2, 45.7], [38.2, 45.7], [37.6, 40.2], [37.6, 40.2], [37.6, 40.2], [39.8, 42.1], [36.1, 43.6], [36.1, 43.6], [36.1, 43.6], [36.0, 47.5], [36.0, 47.5], [39.3, 43.5], [38.8, 44.8], [39.3, 46.9], [39.3, 46.9], [38.7, 49.9], [38.7, 49.9], [38.7, 49.9], [38.7, 49.9], [38.7, 49.9], [38.7, 49.9], [38.7, 49.9]];
    var bbPath2 = [[58.1, 38.0], [90.1, 6.0], [64.4, 62.4], [63.5, 42.3], [129.5, 8.0], [129.5, 8.0], [109.1, 28.8], [133.7, 82.0], [133.7, 82.0], [118.2, 79.1], [118.2, 79.1], [118.2, 79.1], [118.2, 79.1], [118.2, 79.1], [118.2, 79.1], [118.2, 79.1], [118.2, 79.1], [118.2, 79.1], [118.2, 79.1], [118.2, 79.1], [110.8, 83.2], [110.8, 83.2], [110.8, 83.2], [108.7, 82.5], [108.7, 82.5], [108.7, 82.5], [108.7, 82.5], [108.7, 82.5], [108.7, 82.5], [108.7, 82.5], [111.8, 78.4], [111.8, 78.4], [111.8, 78.4], [101.7, 80.3], [101.7, 80.3], [104.2, 92.3], [111.4, 87.0], [117.4, 93.1], [117.4, 93.1], [117.4, 93.1], [117.4, 93.1], [123.8, 94.5], [123.8, 94.5], [123.8, 94.5], [126.4, 91.3], [126.9, 90.7], [126.9, 90.7], [126.9, 90.7], [125.7, 93.2], [125.7, 93.2], [127.9, 94.2], [130.7, 103.0], [124.5, 103.9], [124.5, 103.9], [126.6, 98.4], [126.6, 98.4], [126.6, 98.4], [126.6, 98.4], [126.6, 98.4], [126.6, 98.4], [126.6, 98.4]];
    var bbProp1 = [[24.6, 6.0], [91.1, 57.5], [86.9, 16.9], [92.4, 52.0], [126.0, 54.1], [75.6, 56.0], [66.5, 80.3], [91.6, 100.1], [59.3, 74.5], [109.6, 62.8], [74.9, 57.7], [73.1, 84.4], [88.7, 34.3], [110.4, 70.1], [25.8, 94.3], [20.6, 81.2], [83.3, 69.8], [63.7, 61.7], [73.7, 106.7], [33.8, 54.0], [38.2, 41.5], [22.1, 58.3], [23.6, 58.9], [23.2, 62.6], [30.3, 80.5], [22.8, 72.5], [6.0, 53.4], [17.6, 60.2], [22.1, 65.7], [26.2, 63.1], [32.3, 84.5], [15.4, 59.9], [33.5, 59.3], [23.9, 58.8], [34.3, 56.7], [32.1, 54.0], [38.2, 45.7], [38.6, 50.8], [30.8, 61.0], [40.7, 47.5], [37.6, 40.2], [39.2, 38.7], [34.3, 49.6], [39.8, 42.1], [36.1, 43.6], [34.6, 40.6], [37.8, 43.3], [36.0, 47.5], [42.4, 46.2], [39.3, 43.5], [38.8, 44.8], [39.3, 46.9], [36.9, 44.1], [38.7, 49.9], [39.7, 43.6], [39.3, 53.8], [39.9, 54.9], [36.6, 51.9], [36.4, 42.9], [39.0, 46.5]];
    var bbProp2 = [[90.1, 6.0], [64.4, 62.4], [63.5, 42.3], [129.5, 8.0], [151.2, 6.0], [109.1, 28.8], [133.7, 82.0], [117.1, 124.8], [118.2, 79.1], [102.4, 51.8], [107.9, 131.9], [129.2, 53.7], [143.9, 50.3], [118.3, 64.9], [126.3, 68.5], [114.4, 80.2], [130.2, 101.4], [131.7, 67.7], [105.2, 70.8], [110.8, 83.2], [87.8, 66.7], [77.5, 93.5], [108.7, 82.5], [116.1, 52.7], [126.4, 73.5], [119.8, 72.7], [106.7, 50.2], [89.8, 93.0], [95.0, 76.0], [111.8, 78.4], [99.2, 81.5], [121.6, 74.1], [101.7, 80.3], [98.4, 88.1], [104.2, 92.3], [111.4, 87.0], [117.4, 93.1], [100.9, 105.2], [113.6, 82.8], [116.9, 84.9], [123.8, 94.5], [120.0, 87.7], [117.0, 85.9], [126.4, 91.3], [126.9, 90.7], [133.0, 88.1], [128.9, 82.2], [125.7, 93.2], [123.4, 85.2], [127.9, 94.2], [130.7, 103.0], [124.5, 103.9], [129.0, 103.6], [126.6, 98.4], [131.1, 96.2], [129.8, 97.7], [128.7, 95.4], [127.1, 100.8], [125.4, 100.6], [129.0, 96.2]];
    var bbAccepted = [true, true, true, true, false, true, true, false, true, false, false, false, false, false, false, false, false, false, false, true, false, false, true, false, false, false, false, false, false, true, false, false, true, false, true, true, true, false, false, false, true, false, false, true, true, false, false, true, false, true, true, true, false, true, false, false, false, false, false, false];
    var bbCurScores = [0.424, 0.446, 0.503, 0.451, 0.512, 0.512, 0.558, 0.735, 0.735, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.879, 0.879, 0.879, 0.817, 0.817, 0.817, 0.817, 0.817, 0.817, 0.817, 0.813, 0.813, 0.813, 0.805, 0.805, 0.868, 0.891, 0.951, 0.951, 0.951, 0.951, 0.954, 0.954, 0.954, 0.956, 0.949, 0.949, 0.949, 0.958, 0.958, 0.963, 0.962, 0.968, 0.968, 0.97, 0.97, 0.97, 0.97, 0.97, 0.97, 0.97];
    var bbScores = [0.424, 0.446, 0.503, 0.503, 0.512, 0.512, 0.558, 0.735, 0.735, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.777, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.879, 0.891, 0.951, 0.951, 0.951, 0.951, 0.954, 0.954, 0.954, 0.956, 0.956, 0.956, 0.956, 0.958, 0.958, 0.963, 0.963, 0.968, 0.968, 0.97, 0.97, 0.97, 0.97, 0.97, 0.97, 0.97];

    var wsPath1 = [[24.9, 34.5], [17.4, 26.7], [12.0, 31.4], [9.0, 37.4], [8.6, 44.0], [10.6, 50.8], [14.3, 54.4], [19.1, 53.5], [24.6, 50.4], [30.7, 46.6], [36.9, 44.4], [43.1, 44.7], [48.7, 46.6], [53.3, 49.0], [56.6, 51.0], [58.7, 51.6], [59.4, 51.0], [58.9, 49.4], [57.5, 47.5], [55.3, 46.0], [52.5, 45.4], [49.4, 45.9], [46.1, 47.2], [42.9, 48.6], [40.0, 49.8], [37.6, 50.1], [35.9, 49.6], [34.9, 48.6], [34.7, 47.6], [35.2, 46.9], [36.3, 46.8], [37.8, 47.3], [39.7, 48.2], [41.7, 49.1], [43.6, 49.5], [45.4, 49.3], [46.9, 48.7], [48.0, 47.9], [48.5, 47.3], [48.6, 47.2], [48.3, 47.5], [47.6, 48.1], [46.6, 48.6], [45.4, 48.9], [44.1, 48.8], [42.9, 48.4], [41.9, 48.0], [41.1, 47.6], [40.6, 47.6], [40.4, 47.9], [40.5, 48.3], [40.9, 48.6], [41.5, 48.7], [42.3, 48.5], [43.1, 48.2], [43.8, 47.9], [44.5, 47.8], [45.0, 47.9], [45.3, 48.2], [45.4, 48.4], [45.3, 48.5]];
    var wsPath2 = [[58.1, 38.0], [65.6, 45.7], [72.4, 53.5], [79.1, 61.3], [85.8, 69.1], [92.6, 76.9], [99.5, 84.8], [106.6, 92.7], [113.8, 100.4], [120.9, 107.0], [127.6, 111.0], [133.4, 112.2], [137.8, 111.4], [140.5, 109.2], [141.6, 106.2], [141.4, 102.8], [140.1, 99.4], [138.0, 96.3], [135.3, 93.9], [132.2, 92.4], [129.0, 91.9], [125.9, 92.3], [123.0, 93.6], [120.6, 95.4], [118.9, 97.6], [117.8, 99.8], [117.5, 101.8], [117.8, 103.3], [118.6, 104.2], [119.9, 104.4], [121.5, 104.0], [123.3, 103.0], [125.1, 101.6], [126.7, 100.1], [128.1, 98.6], [129.2, 97.4], [129.9, 96.6], [130.1, 96.2], [129.9, 96.3], [129.4, 96.9], [128.6, 97.7], [127.6, 98.8], [126.5, 99.8], [125.4, 100.7], [124.5, 101.4], [123.8, 101.7], [123.3, 101.7], [123.0, 101.3], [123.1, 100.7], [123.3, 100.0], [123.8, 99.2], [124.4, 98.6], [125.1, 98.1], [125.7, 97.9], [126.3, 98.0], [126.8, 98.3], [127.1, 98.8], [127.2, 99.3], [127.1, 99.8], [126.9, 100.3], [126.6, 100.5]];
    var wsScores = [0.424, 0.494, 0.528, 0.562, 0.607, 0.665, 0.737, 0.819, 0.891, 0.932, 0.941, 0.941, 0.941, 0.941, 0.941, 0.941, 0.941, 0.941, 0.941, 0.941, 0.948, 0.959, 0.966, 0.967, 0.967, 0.967, 0.967, 0.967, 0.967, 0.967, 0.967, 0.967, 0.972, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.974, 0.975, 0.975, 0.975, 0.975, 0.975, 0.975, 0.975];

    // Uniform per-iteration linear glide synchronized to exact 60-iter clock
    function sampleIterPoint(arr, iterFloat) {
      var idx = Math.floor(clamp(iterFloat, 0, N));
      if (idx >= N) return arr[N];
      var frac = iterFloat - idx;
      return [lerp(arr[idx][0], arr[idx + 1][0], frac), lerp(arr[idx][1], arr[idx + 1][1], frac)];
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

    // Pre-render rejected Metropolis probe rays (dotted lines shooting from incumbent)
    var rejectEls = [];
    if (bbRejects) {
      var NS_R = 'http://www.w3.org/2000/svg';
      for (var rk = 0; rk < N; rk++) {
        if (bbAccepted[rk]) continue;
        var l1 = document.createElementNS(NS_R, 'line');
        l1.setAttribute('x1', (28 + bbPath1[rk][0]).toFixed(1));
        l1.setAttribute('y1', (68 + bbPath1[rk][1]).toFixed(1));
        l1.setAttribute('x2', (28 + bbProp1[rk][0]).toFixed(1));
        l1.setAttribute('y2', (68 + bbProp1[rk][1]).toFixed(1));
        l1.setAttribute('stroke', '#f29c9c');
        l1.setAttribute('stroke-width', '0.95');
        l1.setAttribute('stroke-dasharray', '1.8 2.2');
        l1.setAttribute('opacity', '0');
        var l2 = document.createElementNS(NS_R, 'line');
        l2.setAttribute('x1', (28 + bbPath2[rk][0]).toFixed(1));
        l2.setAttribute('y1', (68 + bbPath2[rk][1]).toFixed(1));
        l2.setAttribute('x2', (28 + bbProp2[rk][0]).toFixed(1));
        l2.setAttribute('y2', (68 + bbProp2[rk][1]).toFixed(1));
        l2.setAttribute('stroke', '#9ec9e6');
        l2.setAttribute('stroke-width', '0.95');
        l2.setAttribute('stroke-dasharray', '1.8 2.2');
        l2.setAttribute('opacity', '0');
        bbRejects.appendChild(l1);
        bbRejects.appendChild(l2);
        rejectEls.push({ iter: rk + 1, l1: l1, l2: l2 });
      }
    }

    // Pre-render exact piecewise-linear iteration curves once
    var wsCurveEl = document.getElementById('ws-cv-ws-line');
    var bbCurveEl = document.getElementById('ws-cv-bb-line');
    var bbCurEl = document.getElementById('ws-cv-bb-cur');
    if (wsCurveEl && bbCurveEl) {
      var dWs = '', dBb = '', dBbCur = '';
      for (var k = 0; k <= N; k++) {
        dWs += (k === 0 ? 'M' : ' L') + mapX(k).toFixed(1) + ',' + mapY(wsScores[k]).toFixed(1);
        dBb += (k === 0 ? 'M' : ' L') + mapX(k).toFixed(1) + ',' + mapY(bbScores[k]).toFixed(1);
        dBbCur += (k === 0 ? 'M' : ' L') + mapX(k).toFixed(1) + ',' + mapY(bbCurScores[k]).toFixed(1);
      }
      wsCurveEl.setAttribute('d', dWs);
      bbCurveEl.setAttribute('d', dBb);
      if (bbCurEl) bbCurEl.setAttribute('d', dBbCur);
    }

    var t0 = performance.now();
    schedule(function (now) {
      var t = ((now - t0) / 1000) * motionRate;
      var tCycle = t % 12.0;
      var iterF = reduceMotion ? 40.0 : (tCycle < 10.0 ? (tCycle / 10.0) * N : N);
      var iterInt = Math.min(N, Math.floor(iterF));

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
      var wsRatio = clamp(iterF / 12, 0, 1);
      plG1.setAttribute('r', lerp(36, 52, wsRatio).toFixed(1));
      plG2.setAttribute('r', lerp(36, 52, wsRatio).toFixed(1));

      if (bbTrail1 && bbTrail2) {
        bbTrail1.setAttribute('d', buildIterTrail(bbPath1, 28, 68, iterF, [bx1, by1]));
        bbTrail2.setAttribute('d', buildIterTrail(bbPath2, 28, 68, iterF, [bx2, by2]));
      }
      for (var ri = 0; ri < rejectEls.length; ri++) {
        var rItem = rejectEls[ri];
        var visR = iterInt >= rItem.iter ? '0.9' : '0';
        rItem.l1.setAttribute('opacity', visR);
        rItem.l2.setAttribute('opacity', visR);
      }
      if (wsTrail1 && wsTrail2) {
        wsTrail1.setAttribute('d', buildIterTrail(wsPath1, 226, 68, iterF, [wx1, wy1]));
        wsTrail2.setAttribute('d', buildIterTrail(wsPath2, 226, 68, iterF, [wx2, wy2]));
      }

      var sWs = wsScores[iterInt];
      var sBb = bbScores[iterInt];
      var curIdx = Math.floor(clamp(iterF, 0, N - 1));
      var curFrac = iterF >= N ? 1 : (iterF - curIdx);
      var sWsPlot = lerp(wsScores[curIdx], wsScores[curIdx + 1], curFrac);
      var sBbPlot = lerp(bbScores[curIdx], bbScores[curIdx + 1], curFrac);
      var curX = mapX(iterF);
      if (cursorLine) {
        cursorLine.setAttribute('x1', curX.toFixed(1));
        cursorLine.setAttribute('x2', curX.toFixed(1));
      }
      if (plDot) { plDot.setAttribute('cx', curX.toFixed(1)); plDot.setAttribute('cy', mapY(sWsPlot).toFixed(1)); }
      if (bbDot) { bbDot.setAttribute('cx', curX.toFixed(1)); bbDot.setAttribute('cy', mapY(sBbPlot).toFixed(1)); }
      if (timeLabel) timeLabel.textContent = 'Iter ' + iterInt + ' / ' + N;
      if (wsScoreLbl) wsScoreLbl.textContent = 'S=' + sWs.toFixed(2);
      if (bbScoreLbl) bbScoreLbl.textContent = 'S=' + sBb.toFixed(2);
      if (wsCh) {
        wsCh.textContent = iterInt >= 9 ? 'Ch 36 · 149' : 'Ch 36 · 36';
        wsCh.setAttribute('fill', iterInt >= 9 ? '#8ee8cf' : '#f29c9c');
      }
      if (bbCh) {
        bbCh.textContent = iterInt >= 37 ? 'Ch 36 · 149' : 'Ch 36 · 36';
        bbCh.setAttribute('fill', iterInt >= 37 ? '#8ee8cf' : '#e8b3a8');
      }
    });
  })();
})();
