        // The swipe a study Card rides on: gym-tracker's hand-written pointer
        // events, thresholds, flick speed and axis lock, trimmed to one Card that
        // is dragged in any of four directions. There is no gesture library here
        // and no build step to add one, and pointer events cover mouse and touch
        // in a single path.

        // How far a drag has to travel to count. Horizontal scales with the
        // stage so it feels the same on a phone and a laptop; vertical is a flat
        // pixel distance. A gesture commits on EITHER distance or speed, so a
        // fast flick goes through however short it is, while a slow deliberate
        // drag still has to cross the line.
        const SWIPE_H_FRACTION = 0.18;
        const SWIPE_V_PIXELS = 58;
        // px per ms. About the speed of a flick that is unmistakably a flick.
        const FLICK_SPEED = 0.45;
        // A flick still has to travel far enough to not be a tap with a wobble.
        const FLICK_MIN_PIXELS = 22;
        // Below this, a drag has no direction yet and we refuse to guess, which
        // stops a sloppy diagonal doing two things at once.
        const AXIS_LOCK_PIXELS = 10;
        // How long a Graded Card takes to leave. Must match the .study-card.leaving
        // animation in styles.css.
        const CARD_EXIT_MS = 300;
        // An unflipped Card barely follows a drag it will not act on.
        const DEAD_DRAG = 0.2;

        // flipped: whether the Card has been Flipped. Before a Flip only an
        // upward swipe is live (onFlip); after it all four directions Grade
        // (onGrade('up' | 'right' | 'left' | 'down', { dx, dy })). Anything else
        // springs back and does nothing.
        function useCardSwipe({ flipped, onFlip, onGrade }) {
            const gesture = React.useRef(null);
            const cardRef = React.useRef(null);
            const paintFrame = React.useRef(null);

            React.useEffect(() => () => cancelAnimationFrame(paintFrame.current), []);

            const paint = () => {
                paintFrame.current = null;
                const g = gesture.current;
                const el = cardRef.current;
                if (!g || !g.axis || !el) return;
                const live = flipped ? 1 : DEAD_DRAG;
                const x = g.axis === 'x' ? g.dx * live : 0;
                let y = 0;
                if (g.axis === 'y') y = flipped || g.dy < 0 ? g.dy : g.dy * DEAD_DRAG;
                el.style.transition = 'none';
                el.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
            };

            const onPointerDown = (e) => {
                const now = e.timeStamp || performance.now();
                gesture.current = {
                    x: e.clientX, y: e.clientY, axis: null, dx: 0, dy: 0,
                    width: e.currentTarget.offsetWidth || 320,
                    lastX: e.clientX, lastY: e.clientY, lastT: now, vx: 0, vy: 0,
                };
                e.currentTarget.setPointerCapture(e.pointerId);
            };

            const onPointerMove = (e) => {
                const g = gesture.current;
                if (!g) return;
                g.dx = e.clientX - g.x;
                g.dy = e.clientY - g.y;
                if (!g.axis && Math.hypot(g.dx, g.dy) > AXIS_LOCK_PIXELS) {
                    g.axis = Math.abs(g.dx) > Math.abs(g.dy) ? 'x' : 'y';
                }
                const now = e.timeStamp || performance.now();
                const dt = now - g.lastT;
                if (dt > 0) {
                    g.vx = (e.clientX - g.lastX) / dt;
                    g.vy = (e.clientY - g.lastY) / dt;
                    g.lastX = e.clientX; g.lastY = e.clientY; g.lastT = now;
                }
                if (paintFrame.current === null) paintFrame.current = requestAnimationFrame(paint);
            };

            const release = (cancelled) => {
                const g = gesture.current;
                gesture.current = null;
                cancelAnimationFrame(paintFrame.current);
                paintFrame.current = null;
                if (!g) return;

                // Put the node back to what React rendered and let the CSS
                // transition carry it home: React diffs against its own props,
                // so a transform painted behind its back would otherwise stick.
                const el = cardRef.current;
                if (el) {
                    el.style.transition = '';
                    el.style.transform = '';
                }

                let direction = null;
                if (g.axis === 'x') {
                    const far = Math.abs(g.dx) > g.width * SWIPE_H_FRACTION;
                    const flicked = Math.abs(g.vx) > FLICK_SPEED && Math.abs(g.dx) > FLICK_MIN_PIXELS;
                    if (far || flicked) direction = g.dx > 0 ? 'right' : 'left';
                } else if (g.axis === 'y') {
                    const far = Math.abs(g.dy) > SWIPE_V_PIXELS;
                    const flicked = Math.abs(g.vy) > FLICK_SPEED && Math.abs(g.dy) > FLICK_MIN_PIXELS;
                    if (far || flicked) direction = g.dy > 0 ? 'down' : 'up';
                }
                if (!direction || cancelled) return;
                if (!flipped) {
                    if (direction === 'up') onFlip();
                    return;
                }
                onGrade(direction, { dx: g.dx, dy: g.dy });
            };

            const onPointerUp = () => release(false);
            // The browser took the gesture over (a scroll, a call): the Card
            // springs back and nothing is Graded.
            const onPointerCancel = () => release(true);

            const stageProps = {
                onPointerDown,
                onPointerMove,
                onPointerUp,
                onPointerCancel,
            };
            return { stageProps, cardRef };
        }
