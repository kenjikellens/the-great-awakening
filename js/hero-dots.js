/**
 * Interactive Archival Dot-Matrix Backdrop (OOP).
 * Renders a crisp static dot grid on the hero banner with smooth pointer-proximity highlights.
 */
class HeroDotMatrix {
    constructor(canvasId, hostSelector) {
        this.canvasId = canvasId;
        this.hostSelector = hostSelector;
        this.canvas = null;
        this.ctx = null;
        this.host = null;
        this.rafId = null;
        this.resizeObserver = null;
        this.pointer = { x: -9999, y: -9999, targetX: -9999, targetY: -9999, active: false, strength: 0 };
        this.spacing = 26;
        this.baseRadius = 1.25;
        this.hoverRadius = 155;
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    // Mounts the canvas and binds pointer and resize listeners.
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

    // Sizes the canvas cleanly for devicePixelRatio.
    resize() {
        if (!this.canvas || !this.host || !this.ctx) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = this.host.clientWidth;
        const height = this.host.clientHeight;
        this.width = width;
        this.height = height;
        this.canvas.width = Math.max(1, Math.floor(width * dpr));
        this.canvas.height = Math.max(1, Math.floor(height * dpr));
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // Schedules animation frames only while pointer inertia or fade is settling.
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

    // Draws the archival dot grid with radial pointer illumination.
    draw() {
        if (!this.ctx || !this.width || !this.height) return;
        const ctx = this.ctx;
        ctx.clearRect(0, 0, this.width, this.height);

        const isDark = document.documentElement.classList.contains('dark-theme');
        const baseColor = isDark ? 'rgba(180, 198, 226, 0.14)' : 'rgba(226, 232, 240, 0.18)';
        const startX = (this.width % this.spacing) / 2;
        const startY = (this.height % this.spacing) / 2;

        const hasGlow = !this.reducedMotion && this.pointer.strength > 0.01;
        const rSqMax = this.hoverRadius * this.hoverRadius;

        for (let y = startY; y <= this.height; y += this.spacing) {
            for (let x = startX; x <= this.width; x += this.spacing) {
                let radius = this.baseRadius;
                let fill = baseColor;

                if (hasGlow) {
                    const dx = x - this.pointer.x;
                    const dy = y - this.pointer.y;
                    const distSq = dx * dx + dy * dy;
                    if (distSq < rSqMax) {
                        const t = 1 - Math.sqrt(distSq) / this.hoverRadius;
                        const ease = t * t * this.pointer.strength;
                        radius = this.baseRadius + ease * 1.15;
                        fill = t > 0.55
                            ? `rgba(212, 177, 106, ${(0.24 + ease * 0.62).toFixed(3)})`
                            : `rgba(147, 184, 245, ${(0.2 + ease * 0.45).toFixed(3)})`;
                    }
                }

                ctx.beginPath();
                ctx.arc(x, y, radius, 0, Math.PI * 2);
                ctx.fillStyle = fill;
                ctx.fill();
            }
        }
    }

    // Cleans up event listeners and pending animation frames.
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
    }
}

window.HeroDotMatrix = new HeroDotMatrix('hero-dot-canvas', '.archive-frontdesk');
