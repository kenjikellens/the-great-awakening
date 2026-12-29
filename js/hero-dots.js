/**
 * Circular Edge Dot-Cluster Backdrop (OOP).
 * Draws radial-fading circular dot clusters along the side margins of #dashboard-layer.
 */
class ArchiveDotBackdrop {
    constructor(canvasId, hostSelector) {
        this.canvasId = canvasId;
        this.hostSelector = hostSelector;
        this.canvas = null;
        this.host = null;
        this.ctx = null;
        this.rafId = null;
        this.resizeObserver = null;
        this.pointer = { x: -9999, y: -9999, targetX: -9999, targetY: -9999, active: false, strength: 0 };
        this.spacing = 22;
        this.baseRadius = 1.4;
        this.hoverRadius = 140;
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    // Mounts the section-scoped canvas and binds pointer and resize listeners.
    init() {
        this.destroy();
        this.canvas = document.getElementById(this.canvasId);
        this.host = document.querySelector(this.hostSelector);
        if (!this.canvas || !this.host) return;

        this.ctx = this.canvas.getContext('2d');
        if (!this.ctx) return;

        this.resize();
        this.draw();

        this.onMove = (e) => {
            const rect = this.host.getBoundingClientRect();
            this.pointer.targetX = e.clientX - rect.left;
            this.pointer.targetY = e.clientY - rect.top;
            this.pointer.active = true;
            if (this.pointer.x < -1000) {
                this.pointer.x = this.pointer.targetX;
                this.pointer.y = this.pointer.targetY;
            }
            this.scheduleLoop();
        };

        this.onLeave = () => {
            this.pointer.active = false;
            this.scheduleLoop();
        };

        this.host.addEventListener('pointermove', this.onMove, { passive: true });
        this.host.addEventListener('pointerleave', this.onLeave, { passive: true });

        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => {
                this.resize();
                this.draw();
            });
            this.resizeObserver.observe(this.host);
        } else {
            this.onResize = () => {
                this.resize();
                this.draw();
            };
            window.addEventListener('resize', this.onResize);
        }
    }

    // Resizes the backing bitmap to match the host section and devicePixelRatio.
    resize() {
        if (!this.canvas || !this.host || !this.ctx) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.width = this.host.clientWidth;
        this.height = this.host.clientHeight;
        this.canvas.width = Math.max(1, Math.floor(this.width * dpr));
        this.canvas.height = Math.max(1, Math.floor(this.height * dpr));
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // Animates only while pointer proximity is easing.
    scheduleLoop() {
        if (this.reducedMotion || this.rafId !== null) return;
        const step = () => {
            this.rafId = null;
            const targetStrength = this.pointer.active ? 1 : 0;
            this.pointer.strength += (targetStrength - this.pointer.strength) * 0.16;
            this.pointer.x += (this.pointer.targetX - this.pointer.x) * 0.22;
            this.pointer.y += (this.pointer.targetY - this.pointer.y) * 0.22;

            this.draw();

            const dx = Math.abs(this.pointer.targetX - this.pointer.x);
            const dy = Math.abs(this.pointer.targetY - this.pointer.y);
            const ds = Math.abs(targetStrength - this.pointer.strength);
            if (dx > 0.4 || dy > 0.4 || ds > 0.01) {
                this.rafId = requestAnimationFrame(step);
            }
        };
        this.rafId = requestAnimationFrame(step);
    }

    // Returns radial-fading circular dot cluster definitions positioned on the side margins.
    getClusters() {
        const w = this.width;
        const h = this.height;
        return [
            { cx: w * 0.04, cy: Math.min(260, h * 0.22), r: 240 },
            { cx: w * 0.96, cy: Math.min(540, h * 0.52), r: 260 },
            { cx: w * 0.06, cy: Math.max(h - 240, h * 0.82), r: 210 }
        ];
    }

    // Draws dots strictly inside circular fade zones on the sides, growing subtly near pointer.
    draw() {
        if (!this.ctx || !this.width || !this.height) return;
        const ctx = this.ctx;
        ctx.clearRect(0, 0, this.width, this.height);

        const isDark = document.documentElement.classList.contains('dark-theme');
        const rgb = isDark ? '122, 162, 247' : '29, 53, 87';
        const clusters = this.getClusters();
        const hasGlow = !this.reducedMotion && this.pointer.strength > 0.01;
        const hoverSqMax = this.hoverRadius * this.hoverRadius;

        const drawn = new Set();

        for (const cluster of clusters) {
            const minX = Math.max(0, Math.floor((cluster.cx - cluster.r) / this.spacing) * this.spacing);
            const maxX = Math.min(this.width, cluster.cx + cluster.r);
            const minY = Math.max(0, Math.floor((cluster.cy - cluster.r) / this.spacing) * this.spacing);
            const maxY = Math.min(this.height, cluster.cy + cluster.r);
            const rSq = cluster.r * cluster.r;

            for (let y = minY; y <= maxY; y += this.spacing) {
                for (let x = minX; x <= maxX; x += this.spacing) {
                    const key = `${x},${y}`;
                    if (drawn.has(key)) continue;

                    const cdx = x - cluster.cx;
                    const cdy = y - cluster.cy;
                    const distSq = cdx * cdx + cdy * cdy;
                    if (distSq >= rSq) continue;

                    drawn.add(key);

                    // Radial fade-out from cluster center to perimeter (no hard circle border).
                    const norm = Math.sqrt(distSq) / cluster.r;
                    const falloff = Math.pow(1 - norm, 1.7);
                    if (falloff <= 0.03) continue;

                    let radius = this.baseRadius * (0.45 + 0.85 * falloff);
                    let alpha = (isDark ? 0.34 : 0.28) * falloff;

                    if (hasGlow) {
                        const pdx = x - this.pointer.x;
                        const pdy = y - this.pointer.y;
                        const pDistSq = pdx * pdx + pdy * pdy;
                        if (pDistSq < hoverSqMax) {
                            const pt = 1 - Math.sqrt(pDistSq) / this.hoverRadius;
                            const ease = pt * pt * this.pointer.strength;
                            radius += ease * 1.35 * falloff;
                            alpha = Math.min(0.75, alpha + ease * 0.28 * falloff);
                        }
                    }

                    ctx.beginPath();
                    ctx.arc(x, y, radius, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
                    ctx.fill();
                }
            }
        }
    }

    // Cleans up listeners and pending animation frames when navigating away from Home.
    destroy() {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        if (this.host && this.onMove) {
            this.host.removeEventListener('pointermove', this.onMove);
            this.host.removeEventListener('pointerleave', this.onLeave);
        }
        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }
        if (this.onResize) {
            window.removeEventListener('resize', this.onResize);
            this.onResize = null;
        }
        this.canvas = null;
        this.host = null;
        this.ctx = null;
    }
}

window.ArchiveDotBackdrop = new ArchiveDotBackdrop('preview-dot-canvas', '#dashboard-layer');
