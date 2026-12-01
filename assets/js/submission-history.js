(() => {
    let active = null;
    let closeTimer;

    function cancelClose() {
        window.clearTimeout(closeTimer);
    }

    function close() {
        cancelClose();
        if (!active) return;
        active.panel.hidePopover();
        active.trigger.setAttribute('aria-expanded', 'false');
        active = null;
    }

    function position() {
        if (!active) return;
        const anchor = active.trigger.getBoundingClientRect();
        const panel = active.panel.getBoundingClientRect();
        const left = Math.max(12, Math.min(anchor.left, window.innerWidth - panel.width - 12));
        const below = anchor.bottom + 8;
        const top = below + panel.height <= window.innerHeight - 12
            ? below : Math.max(12, anchor.top - panel.height - 8);
        active.panel.style.left = `${left}px`;
        active.panel.style.top = `${top}px`;
    }

    function open(trigger, panel) {
        cancelClose();
        if (active && active.trigger !== trigger) close();
        if (!active) {
            active = { trigger, panel, pinned: false };
            panel.showPopover();
            trigger.setAttribute('aria-expanded', 'true');
        }
        position();
    }

    function scheduleClose() {
        cancelClose();
        if (active && !active.pinned) closeTimer = window.setTimeout(close, 180);
    }

    document.querySelectorAll('[data-submission-history]').forEach(trigger => {
        const panel = document.getElementById(trigger.dataset.submissionHistory);
        if (!panel) return;
        if (typeof panel.showPopover !== 'function') {
            trigger.title = panel.textContent.replace(/\s+/g, ' ').trim();
            return;
        }
        trigger.addEventListener('pointerenter', event => {
            if (event.pointerType === 'mouse') open(trigger, panel);
        });
        trigger.addEventListener('pointerleave', scheduleClose);
        trigger.addEventListener('focus', () => open(trigger, panel));
        trigger.addEventListener('click', () => {
            if (active && active.trigger === trigger && active.pinned) {
                close();
            } else {
                open(trigger, panel);
                active.pinned = true;
            }
        });
        panel.addEventListener('pointerenter', cancelClose);
        panel.addEventListener('pointerleave', scheduleClose);
    });

    function dismissOutside(event) {
        if (active && !active.trigger.contains(event.target) && !active.panel.contains(event.target)) close();
    }
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') close();
    });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
})();
