// Mobile Navigation Toggle
const hamburger = document.querySelector('.hamburger');
const navMenu = document.querySelector('.nav-menu');
const navBackdrop = document.querySelector('.nav-backdrop');

function openNav() {
  navMenu?.classList.add('active');
  hamburger?.classList.add('active');
  navBackdrop?.classList.add('visible');
  document.body.style.overflow = 'hidden';
}

function closeNav() {
  navMenu?.classList.remove('active');
  hamburger?.classList.remove('active');
  navBackdrop?.classList.remove('visible');
  document.body.style.overflow = '';
}

hamburger?.addEventListener('click', () => {
  if (navMenu?.classList.contains('active')) closeNav();
  else openNav();
});

navBackdrop?.addEventListener('click', closeNav);

// Fetch and display notices
const API_URL = window.ENV?.API_URL || 'https://bncc-s1ml.onrender.com';

async function loadNotices() {
  const container = document.getElementById('notices-container');
  if (!container) return;

  try {
    const res = await fetch(API_URL + '/notices');
    const data = await res.json();

    if (data.notices && data.notices.length > 0) {
      container.innerHTML = data.notices.map(notice => formatNotice(notice)).join('');
    } else {
      container.innerHTML = `
        <div class="notice-placeholder scroll-reveal-up">
          <div class="notice-item">
            <h4>No Notices Available</h4>
            <p>Check back later for updates from BMARPC Air Wing administration.</p>
          </div>
        </div>
      `;
    }
    // Cards/placeholder are injected after the page-load observer was built,
    // so they still sit at opacity:0 until observed. Re-observe the dynamic ones.
    container.querySelectorAll('.scroll-reveal, .scroll-reveal-up').forEach(el => {
      scrollRevealObserver.observe(el);
    });
  } catch (e) {
    container.innerHTML = `
      <div class="notice-placeholder scroll-reveal-up">
        <div class="notice-item">
          <h4>Error Loading Notices</h4>
          <p>Unable to load notifications. Please check your connection.</p>
        </div>
      </div>
    `;
    container.querySelectorAll('.scroll-reveal, .scroll-reveal-up').forEach(el => {
      scrollRevealObserver.observe(el);
    });
  }
}

// Make a (possibly relative) image URL renderable from the site host.
// Notice images live on the API server's local /uploads dir, so relative
// paths must be prefixed with API_URL to load on Netlify.
function absImgUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return API_URL + (url.startsWith('/') ? url : '/' + url);
}

function formatNotice(notice) {
  const d = new Date(notice.createdAt);
  const day = String(d.getDate());
  const month = d.toLocaleDateString('en-US', { month: 'short' });
  const year = d.getFullYear();

  let cardClass = 'notice-routine';
  let typeClass = 'general';
  let typeLabel = 'General';
  if (notice.type === 'urgent') {
    cardClass = 'notice-urgent';
    typeClass = 'urgent';
    typeLabel = 'Urgent';
  } else if (notice.type === 'upcoming') {
    typeClass = 'training';
    typeLabel = 'Training';
  }

  const imgSrc = absImgUrl(notice.imageUrl);

  return `
    <div class="notice-card ${cardClass} scroll-reveal">
      <div class="notice-date-badge" aria-label="${day} ${month} ${year}">
        <span class="day">${day}</span>
        <span class="month">${month} ${year}</span>
      </div>
      <div class="notice-card-body">
        <span class="notice-category ${typeClass}">${typeLabel}</span>
        <h3 class="notice-title">${notice.title}</h3>
        <p class="notice-desc">${notice.content}</p>
        ${imgSrc ? `<img src="${imgSrc}" alt="${notice.title}">` : ''}
      </div>
    </div>
  `;
}

loadNotices();

// "View All Notices" — smooth-scroll back to the top of the notice list
document.getElementById('viewAllNotices')?.addEventListener('click', () => {
  document.getElementById('notices-container')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// Close nav when clicking a link
document.querySelectorAll('.nav-menu a').forEach(link => {
  link.addEventListener('click', closeNav);
});

// Active nav on scroll
const sections = document.querySelectorAll('section[id]');
const navLinks = document.querySelectorAll('.nav-menu a');

window.addEventListener('scroll', () => {
  let current = '';
  sections.forEach(section => {
    const sectionTop = section.offsetTop - 120;
    if (scrollY >= sectionTop) current = section.getAttribute('id');
  });
  navLinks.forEach(link => {
    if (link.getAttribute('href') === `#${current}`) {
      navLinks.forEach(l => l.classList.remove('active'));
      link.classList.add('active');
    }
  });
});

// Enrollment Form Submission
const enrollForm = document.getElementById('enrollForm');
const formResponse = document.getElementById('formResponse');

enrollForm?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const submitBtn = enrollForm.querySelector('button[type="submit"]');
  const originalText = submitBtn.textContent;
  submitBtn.textContent = 'Submitting Application...';
  submitBtn.disabled = true;

  try {
    // Send to Netlify Forms: Netlify intercepts the POST and captures the submission
    const submission = new FormData(enrollForm);
    submission.append('submittedAt', new Date().toISOString());
    await fetch(window.location.href, {
      method: 'POST',
      body: submission,
      headers: { 'Accept': 'application/json' },
    });
    formResponse.innerHTML = '<span style="color:#2e7d32;">✅ Application submitted successfully! The Platoon Commander will review and contact you soon.</span>';
    enrollForm.reset();
  } catch (err) {
    console.error('Form submission failed:', err);
    formResponse.innerHTML = '<span style="color:#c62828;">⚠️ Something went wrong. Please try again or contact us via the notice page.</span>';
  } finally {
    submitBtn.textContent = originalText;
    submitBtn.disabled = false;
    setTimeout(() => { formResponse.innerHTML = ''; }, 6000);
  }
});

// File-input filename display for admin.html
document.querySelectorAll('input[type="file"]').forEach(input => {
  const label = input.closest('.file-upload')?.querySelector('.file-upload-btn')
    || input.parentElement?.querySelector('label');
  if (!label) return;
  input.addEventListener('change', () => {
    label.innerHTML = input.files.length
      ? `<i class="fas fa-file-image"></i> ${input.files[0].name}`
      : `<i class="fas fa-upload"></i> Choose Image`;
  });
});

// Smooth scroll for anchor links
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', function(e) {
    const targetId = this.getAttribute('href');
    if (targetId === '#') return;
    const target = document.querySelector(targetId);
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
});

// Scroll reveal animation using Intersection Observer
const scrollRevealObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
    }
  });
}, { threshold: 0.15 });

const scrollRevealElements = document.querySelectorAll('.scroll-reveal, .scroll-reveal-up');
scrollRevealElements.forEach(el => {
  scrollRevealObserver.observe(el);
});

// Legacy scroll reveal for elements using opacity/transform (CSS transition-based)
const legacyObserverOptions = { threshold: 0.1, rootMargin: '0px 0px -50px 0px' };
const legacyObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.style.opacity = '1';
      entry.target.style.transform = 'translateY(0)';
    }
  });
}, legacyObserverOptions);

document.querySelectorAll('.card, .leader-card, .gallery-item, .stat-box, .feature-item, .rank-box, .card-sm').forEach(el => {
  el.style.opacity = '0';
  el.style.transform = 'translateY(25px)';
  el.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
  legacyObserver.observe(el);
});

// Section header reveal on scroll
const sectionHeaders = document.querySelectorAll('.section-header');
const headerObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
    }
  });
}, { threshold: 0.2 });

sectionHeaders.forEach(header => {
  headerObserver.observe(header);
});

// Staggered gallery animations (CSS handles delays)
window.addEventListener('load', () => {
  setTimeout(() => {
    const galleryItems = document.querySelectorAll('.gallery-item');
    galleryItems.forEach((el, index) => {
      el.style.animationDelay = `${0.1 + (index * 0.05)}s`;
    });
  }, 100);
});