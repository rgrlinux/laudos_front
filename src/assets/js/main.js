// Função para disparar a impressão
const setupPrint = () => {
  const printBtn = document.querySelector("#btn-print");

  if (printBtn) {
    printBtn.addEventListener("click", () => {
      // Aqui você pode adicionar uma classe no body se precisar
      // de ajustes de última hora antes de abrir o diálogo
      document.getElementById("print-date").innerText =
        new Date().toLocaleDateString("pt-BR");
      window.print();
    });
  }
};

// Inicializa quando o DOM estiver pronto
document.addEventListener("DOMContentLoaded", () => {
  setupPrint();
  console.log("Hub 42 Print System Ready");
});
