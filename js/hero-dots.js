/**
 * Subtle Global Dot-Matrix Backdrop (OOP).
 * Renders non-connected dots on the page canvas outside the hero banner, growing subtly near the pointer.
 */
class ArchiveDotBackdrop {
    constructor(canvasId) {
        this.canvasId = canvasId;
        this.canvas = null;
        this.ctx = null;
        this.rafId = null;
        this.pointer = { x: -9999, y: -9999, targetX: -9999, targetY: -9999, active: false, strength: 0 };
        this.spacing = 28;
        this.baseRadius = 1.25;
        this.hoverRadius = 150;
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    // Mounts the full-viewport canvas and binds window pointer and resize listeners.
    init() {
        if (this.canvas) return;
        this.canvas = document.getElementById(this.canvasId);
        if (!this.canvas) return;

        this.ctx = this.canvas.getContext('2d');
        if (!this.ctx) return;

        this.resize();
        this.draw();

        this.onMove = (e) => {
            this.pointer.targetX = e.clientX;
            this.pointer.targetY = e.clientY;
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

        this.onResize = () => {
            this.resize();
            this.draw();
        };

        window.addEventListener('pointermove', this.onMove, { passive: true });
        document.addEventListener('mouseleave', this.onLeave, { passive: true });
        window.addEventListener('resize', this.onResize, { passive: true });
    }

    // Resizes the backing bitmap to match the viewport and devicePixelRatio.
    resize() {
        if (!this.canvas || !this.ctx) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.width = window.innerWidth;
        this.height = window.innerHeight;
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

    // Draws standalone dots with subtle proximity scaling and zero connecting lines.
    draw() {
        if (!this.ctx || !this.width || !this.height) return;
        const ctx = this.ctx;
        ctx.clearRect(0, 0, this.width, this.height);

        const isDark = document.documentElement.classList.contains('dark-theme');
        const baseColor = isDark ? 'rgba(180, 196, 224, 0.14)' : 'rgba(29, 53, 87, 0.13)';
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
                        radius = this.baseRadius + ease * 1.35;
                        fill = isDark
                            ? `rgba(122, 162, 247, ${(0.18 + ease * 0.42).toFixed(3)})`
                            : `rgba(29, 53, 87, ${(0.16 + ease * 0.38).toFixed(3)})`;
                    }
                }

                ctx.beginPath();
                ctx.arc(x, y, radius, 0, Math.PI * 2);
                ctx.fillStyle = fill;
                ctx.fill();
            }
        }
    }
}

window.ArchiveDotBackdrop = new ArchiveDotBackdrop('bg-dot-canvas');
document.addEventListener('DOMContentLoaded', () => {
    window.ArchiveDotBackdrop.init();
});
