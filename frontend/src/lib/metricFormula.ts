const precedence: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 3 };

export function evaluateMetricFormula(formula: string, values: Record<string, number>): number | null {
  const expression = formula.trim();
  const tokens: string[] = [];
  const pattern = /\s*([A-Za-z_][A-Za-z0-9_]*|(?:\d+\.?\d*|\.\d+)|[()+\-*/^])/y;
  let position = 0;
  while (position < expression.length) {
    pattern.lastIndex = position;
    const match = pattern.exec(expression);
    if (!match) return null;
    tokens.push(match[1]);
    position = pattern.lastIndex;
  }

  const output: string[] = [];
  const operators: string[] = [];
  for (const token of tokens) {
    if (/^(?:\d+\.?\d*|\.\d+)$/.test(token) || /^[A-Za-z_]/.test(token)) output.push(token);
    else if (token === "(") operators.push(token);
    else if (token === ")") {
      while (operators.length && operators[operators.length - 1] !== "(") output.push(operators.pop()!);
      if (operators.pop() !== "(") return null;
    } else {
      while (operators.length && operators[operators.length - 1] !== "(" && (precedence[operators[operators.length - 1]] > precedence[token] || (precedence[operators[operators.length - 1]] === precedence[token] && token !== "^"))) output.push(operators.pop()!);
      operators.push(token);
    }
  }
  while (operators.length) {
    const operator = operators.pop()!;
    if (operator === "(") return null;
    output.push(operator);
  }

  const stack: number[] = [];
  for (const token of output) {
    if (Object.prototype.hasOwnProperty.call(precedence, token)) {
      const right = stack.pop();
      const left = stack.pop();
      if (left === undefined || right === undefined) return null;
      const result = token === "+" ? left + right : token === "-" ? left - right : token === "*" ? left * right : token === "/" ? left / right : left ** right;
      if (!Number.isFinite(result)) return null;
      stack.push(result);
    } else {
      const value = /^[A-Za-z_]/.test(token) ? values[token] : Number(token);
      if (!Number.isFinite(value)) return null;
      stack.push(value);
    }
  }
  return stack.length === 1 ? stack[0] : null;
}
