const langButton = document.getElementById('langBtn');

langButton.addEventListener('click', () => {
  const useGujarati = langButton.textContent.trim() === 'ગુજરાતી';
  document.documentElement.lang = useGujarati ? 'gu' : 'en';
  document.querySelectorAll('[data-en][data-gu]').forEach((element) => {
    element.textContent = useGujarati ? element.dataset.gu : element.dataset.en;
  });
  langButton.textContent = useGujarati ? 'English' : 'ગુજરાતી';
});
