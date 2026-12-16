import * as ts from 'typescript';

// Parse a single in-memory snippet. No program, module resolution, type checking
// or execution. Only simple identifiers are supported as collection names.
function collection(node: ts.Node): string | undefined {
  if (ts.isPropertyAccessExpression(node) && node.name.text === 'length' && ts.isIdentifier(node.expression)) {
    return node.expression.text;
  }
}

function isRead(node: ts.ElementAccessExpression): boolean {
  return !(ts.isBinaryExpression(node.parent) && node.parent.left === node
    && node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken);
}

function loopReadsIndex(loop: ts.ForStatement): boolean {
  const test = loop.condition;
  if (!test || !ts.isBinaryExpression(test) || test.operatorToken.kind !== ts.SyntaxKind.LessThanEqualsToken
    || !ts.isIdentifier(test.left)) return false;
  const name = collection(test.right);
  const index = test.left.text;
  const step = loop.incrementor;
  if (!name || !step || !(ts.isPostfixUnaryExpression(step) || ts.isPrefixUnaryExpression(step))
    || step.operator !== ts.SyntaxKind.PlusPlusToken || !ts.isIdentifier(step.operand) || step.operand.text !== index) return false;

  let found = false;
  function visit(node: ts.Node): void {
    if (found || ts.isFunctionLike(node) || ts.isIterationStatement(node, false)) return;
    if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name
      && ts.isIdentifier(node.argumentExpression) && node.argumentExpression.text === index && isRead(node)) {
      found = true;
    } else {
      ts.forEachChild(node, visit);
    }
  }
  visit(loop.statement);
  return found;
}

// Recognize common guards without claiming full control-flow analysis.
function guarded(node: ts.BinaryExpression, name: string, source: ts.SourceFile): boolean {
  const length = name + '.length';
  const compact = (expr: ts.Expression) => expr.getText(source).replace(/\s/g, '');
  for (let child: ts.Node = node; child.parent && !ts.isFunctionLike(child); child = child.parent) {
    const parent = child.parent;
    if ((ts.isConditionalExpression(parent) && child === parent.whenTrue)
      || (ts.isIfStatement(parent) && child === parent.thenStatement)) {
      if ([length, length + '>0', length + '!==0'].includes(compact(ts.isIfStatement(parent) ? parent.expression : parent.condition))) return true;
    }
    if (ts.isBlock(parent) || ts.isSourceFile(parent)) {
      const previous = parent.statements[parent.statements.indexOf(child as ts.Statement) - 1];
      if (previous && ts.isIfStatement(previous)
        && ['!' + length, length + '===0', length + '==0'].includes(compact(previous.expression))) {
        const branch = previous.thenStatement;
        const first = ts.isBlock(branch) ? branch.statements[0] : branch;
        if (first && (ts.isReturnStatement(first) || ts.isThrowStatement(first))) return true;
      }
    }
  }
  return false;
}

const unsupported = 'Trecho incompleto ou linguagem não suportada. A revisão aceita apenas JavaScript e TypeScript.';
const limits = 'Análise limitada a três padrões de acesso e cálculo com coleções.';

export function reviewCode(input: string, detailed: boolean): string {
  try {
    const source = ts.createSourceFile('snippet.ts', input, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const diagnostics = (source as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics;
    if (diagnostics.length || !source.statements.length) return unsupported;

    const findings: string[] = [];
    function add(node: ts.Node, issue: string, detail: string): void {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      findings.push(`Linha ${line} · ${issue}${detailed ? ' ' + detail : ''}`);
    }

    function visit(node: ts.Node): void {
      if (findings.length >= 6) return;
      if (ts.isForStatement(node) && loopReadsIndex(node)) {
        add(node.condition!,
          'O laço com <= lê além do fim do vetor. A leitura devolve undefined e pode levar a NaN em cálculos. Troque <= por <.',
          'Os índices válidos vão de zero até o tamanho menos um. Teste com um único elemento.');
      }
      if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression)
        && node.expression.text === collection(node.argumentExpression) && isRead(node)) {
        add(node,
          'O índice igual ao tamanho aponta para uma posição inexistente. Para ler o último elemento, use .at(-1) e trate o vetor vazio.',
          'Em um vetor de tamanho 3, o último índice é 2.');
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.SlashToken) {
        const name = collection(node.right);
        if (name && !guarded(node, name, source)) {
          add(node,
            'Se a coleção estiver vazia, dividir pelo tamanho pode produzir NaN ou Infinity. Trate o caso vazio antes da divisão.',
            'Defina se a ausência de dados deve devolver um valor opcional ou interromper o cálculo.');
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    if (!findings.length) return `Nenhum problema foi identificado pelas regras disponíveis. ${limits}`;
    return [...findings, limits].join('\n\n');
  } catch (error) {
    // A deeply nested fragment can exceed the parser's stack even below the size cap.
    if (error instanceof RangeError) return unsupported;
    throw error;
  }
}
