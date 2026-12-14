// FAQ Accordion Functionality
const faqItems = document.querySelectorAll('.faq-item');

faqItems.forEach(item => {
    const question = item.querySelector('.faq-question');
    question.setAttribute('role', 'button');
    question.setAttribute('tabindex', '0');
    question.setAttribute('aria-expanded', item.classList.contains('active') ? 'true' : 'false');
    
    const toggle = () => {
        const willOpen = !item.classList.contains('active');
        faqItems.forEach(otherItem => {
            otherItem.classList.remove('active');
            otherItem.querySelector('.faq-question')?.setAttribute('aria-expanded', 'false');
        });
        item.classList.toggle('active', willOpen);
        question.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    };

    question.addEventListener('click', toggle);
    question.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            toggle();
        }
    });
});

// Optional: Open first FAQ by default
if (faqItems.length > 0) {
    faqItems[0].classList.add('active');
    faqItems[0].querySelector('.faq-question')?.setAttribute('aria-expanded', 'true');
}