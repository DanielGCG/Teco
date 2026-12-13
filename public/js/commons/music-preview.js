(function () {
    let currentAudio = null;
    let currentEl = null;

    function stop() {
        if (currentAudio) {
            currentAudio.pause();
            currentAudio = null;
        }
        if (currentEl) {
            currentEl.classList.remove('is-playing');
            currentEl = null;
        }
    }

    function toggle(el) {
        const url = el?.dataset?.preview;
        if (!url) return;

        if (currentEl === el && currentAudio && !currentAudio.paused) {
            stop();
            return;
        }

        stop();
        currentAudio = new Audio(url);
        currentAudio.volume = 0.1;
        currentEl = el;
        el.classList.add('is-playing');
        currentAudio.addEventListener('ended', stop);
        currentAudio.play().catch(stop);
    }

    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('.music-preview-cover[data-preview]');
        if (!trigger) return;
        e.preventDefault();
        e.stopPropagation();
        toggle(trigger);
    });

    window.MusicPreview = { toggle, stop };
})();
