// Só a resposta do pedido mais recente vale: uma antiga que chegue depois é descartada.
export function latestOnly() {
  let current = 0;
  return () => {
    const id = ++current;
    return () => id === current;
  };
}
