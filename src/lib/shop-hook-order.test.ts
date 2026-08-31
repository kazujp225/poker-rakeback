import { readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import { describe, expect, test } from "vitest"

type PageCase = {
  name: string
  relativePath: string
  requiresEffectGuard: boolean
  effectDependencies: string[]
  /** mock store 由来の auth/roomId 形を要求するか（既定 true）。 */
  usesMockStore?: boolean
}

const pages: PageCase[] = [
  {
    name: "point approvals",
    relativePath: "src/app/(shop)/shop/point-approvals/page.tsx",
    requiresEffectGuard: true,
    effectDependencies: ["isShopStaff", "loadAllData", "roomId"],
  },
  {
    name: "players",
    relativePath: "src/app/(shop)/shop/players/page.tsx",
    requiresEffectGuard: true,
    effectDependencies: ["isShopStaff", "roomId"],
  },
  {
    name: "billing",
    relativePath: "src/app/(shop)/shop/billing/page.tsx",
    requiresEffectGuard: false,
    effectDependencies: [],
    // W-46 で mock store を捨てて useSession ベースにしたため、
    // state.auth 由来の形は取らない（hook 順の不変条件は別テストで担保）。
    usesMockStore: false,
  },
]

type LoadedComponent = {
  body: ts.Block
}

type HookCall = {
  name: string
  statementIndex: number
  isConditional: boolean
  isNested: boolean
}

function loadDefaultComponent(relativePath: string): LoadedComponent {
  const absolutePath = path.resolve(process.cwd(), relativePath)
  const sourceFile = ts.createSourceFile(
    absolutePath,
    readFileSync(absolutePath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const component = sourceFile.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) &&
      statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true &&
      statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword) === true,
  )
  if (!component?.body) throw new Error(`Default component not found: ${relativePath}`)
  return { body: component.body }
}

function hookName(expression: ts.Expression): string | undefined {
  const name = ts.isIdentifier(expression)
    ? expression.text
    : ts.isPropertyAccessExpression(expression)
      ? expression.name.text
      : undefined
  return name && /^use[A-Z0-9]/.test(name) ? name : undefined
}

function isConditionalAncestor(node: ts.Node): boolean {
  if (
    ts.isIfStatement(node) ||
    ts.isConditionalExpression(node) ||
    ts.isForStatement(node) ||
    ts.isForInStatement(node) ||
    ts.isForOfStatement(node) ||
    ts.isWhileStatement(node) ||
    ts.isDoStatement(node) ||
    ts.isSwitchStatement(node) ||
    ts.isCaseClause(node) ||
    ts.isCatchClause(node)
  ) {
    return true
  }
  return ts.isBinaryExpression(node) &&
    (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
}

function collectHookCalls(body: ts.Block): HookCall[] {
  const calls: HookCall[] = []

  body.statements.forEach((statement, statementIndex) => {
    const visit = (node: ts.Node, ancestors: ts.Node[]) => {
      if (ts.isCallExpression(node)) {
        const name = hookName(node.expression)
        if (name) {
          calls.push({
            name,
            statementIndex,
            isConditional: ancestors.some(isConditionalAncestor),
            isNested: ancestors.some((ancestor) => ts.isFunctionLike(ancestor)),
          })
        }
      }
      ts.forEachChild(node, (child) => visit(child, [...ancestors, node]))
    }
    visit(statement, [])
  })

  return calls
}

function returnStatement(statement: ts.Statement): ts.ReturnStatement | undefined {
  if (ts.isReturnStatement(statement)) return statement
  if (!ts.isIfStatement(statement)) return undefined
  if (ts.isReturnStatement(statement.thenStatement)) return statement.thenStatement
  if (ts.isBlock(statement.thenStatement) && statement.thenStatement.statements.length === 1) {
    const [onlyStatement] = statement.thenStatement.statements
    return ts.isReturnStatement(onlyStatement) ? onlyStatement : undefined
  }
  return undefined
}

function isNullReturn(statement: ts.Statement): boolean {
  const returned = returnStatement(statement)
  return returned?.expression?.kind === ts.SyntaxKind.NullKeyword
}

function unwrapParentheses(expression: ts.Expression): ts.Expression {
  let current = expression
  while (ts.isParenthesizedExpression(current)) current = current.expression
  return current
}

function isJsxReturn(statement: ts.Statement): boolean {
  if (!ts.isReturnStatement(statement) || !statement.expression) return false
  const expression = unwrapParentheses(statement.expression)
  return ts.isJsxElement(expression) ||
    ts.isJsxSelfClosingElement(expression) ||
    ts.isJsxFragment(expression)
}

function findVariable(body: ts.Block, name: string): ts.VariableDeclaration | undefined {
  for (const statement of body.statements) {
    if (!ts.isVariableStatement(statement)) continue
    const declaration = statement.declarationList.declarations.find(
      (candidate) => ts.isIdentifier(candidate.name) && candidate.name.text === name,
    )
    if (declaration) return declaration
  }
  return undefined
}

function variableStatementIndex(body: ts.Block, name: string): number {
  return body.statements.findIndex(
    (statement) => ts.isVariableStatement(statement) &&
      statement.declarationList.declarations.some(
        (declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === name,
      ),
  )
}

function propertyPath(expression: ts.Expression | undefined): string | undefined {
  if (!expression) return undefined
  if (ts.isIdentifier(expression)) return expression.text
  if (!ts.isPropertyAccessExpression(expression)) return undefined
  const parent = propertyPath(expression.expression)
  return parent ? `${parent}.${expression.name.text}` : undefined
}

function isShopStaffInitializer(initializer: ts.Expression | undefined): boolean {
  if (!initializer || !ts.isBinaryExpression(initializer)) return false
  if (initializer.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) return false
  return propertyPath(initializer.left) === "auth.role" &&
    ts.isStringLiteral(initializer.right) &&
    initializer.right.text === "shop_staff"
}

function isSafeRoomIdInitializer(initializer: ts.Expression | undefined): boolean {
  return Boolean(
    initializer &&
    ts.isConditionalExpression(initializer) &&
    ts.isIdentifier(initializer.condition) &&
    initializer.condition.text === "isShopStaff" &&
    propertyPath(initializer.whenTrue) === "auth.roomId" &&
    ts.isStringLiteral(initializer.whenFalse) &&
    initializer.whenFalse.text === "",
  )
}

function isNegatedIdentifier(expression: ts.Expression, name: string): boolean {
  return ts.isPrefixUnaryExpression(expression) &&
    expression.operator === ts.SyntaxKind.ExclamationToken &&
    ts.isIdentifier(expression.operand) &&
    expression.operand.text === name
}

function isShopReturn(statement: ts.Statement): boolean {
  return ts.isIfStatement(statement) &&
    isNegatedIdentifier(statement.expression, "isShopStaff") &&
    isNullReturn(statement)
}

function effectCall(body: ts.Block): ts.CallExpression | undefined {
  for (const statement of body.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) continue
    if (hookName(statement.expression.expression) === "useEffect") return statement.expression
  }
  return undefined
}

function guardNames(expression: ts.Expression): string[] {
  if (
    ts.isBinaryExpression(expression) &&
    expression.operatorToken.kind === ts.SyntaxKind.BarBarToken
  ) {
    return [...guardNames(expression.left), ...guardNames(expression.right)]
  }
  if (
    ts.isPrefixUnaryExpression(expression) &&
    expression.operator === ts.SyntaxKind.ExclamationToken &&
    ts.isIdentifier(expression.operand)
  ) {
    return [expression.operand.text]
  }
  return []
}

function guardReturns(firstStatement: ts.Statement): boolean {
  if (!ts.isIfStatement(firstStatement)) return false
  const returned = returnStatement(firstStatement)
  return returned !== undefined && returned.expression === undefined
}

describe("shop page hook order", () => {
  test.each(pages)("$nameはhookを無条件で同じ順序に保つ", ({ relativePath }) => {
    const { body } = loadDefaultComponent(relativePath)
    const hooks = collectHookCalls(body)

    expect(hooks.length).toBeGreaterThan(0)
    expect(hooks.filter((hook) => hook.isConditional)).toEqual([])
    expect(hooks.filter((hook) => hook.isNested)).toEqual([])
  })

  test.each(pages)("$nameはrole returnを全hook後かつJSX直前に置く", ({ relativePath }) => {
    const { body } = loadDefaultComponent(relativePath)
    const hooks = collectHookCalls(body)
    const roleReturnIndex = body.statements.findIndex(isShopReturn)
    const jsxReturnIndex = body.statements.findIndex(isJsxReturn)

    expect(roleReturnIndex).toBeGreaterThan(Math.max(...hooks.map((hook) => hook.statementIndex)))
    expect(roleReturnIndex).toBe(jsxReturnIndex - 1)
  })

  test.each(pages.filter((page) => page.usesMockStore !== false))(
    "$nameは非shop render用の安全なroomIdをhook前に導出する",
    ({ relativePath }) => {
    const { body } = loadDefaultComponent(relativePath)
    const hooks = collectHookCalls(body)
    const auth = findVariable(body, "auth")
    const isShopStaff = findVariable(body, "isShopStaff")
    const roomId = findVariable(body, "roomId")

    expect(propertyPath(auth?.initializer)).toBe("state.auth")
    expect(isShopStaffInitializer(isShopStaff?.initializer)).toBe(true)
    expect(isSafeRoomIdInitializer(roomId?.initializer)).toBe(true)
    expect(body.statements.some(isShopReturn)).toBe(true)
    const firstHookAfterStore = Math.min(
      ...hooks.filter((hook) => hook.name !== "useMockStore").map((hook) => hook.statementIndex),
    )
    expect(variableStatementIndex(body, "roomId")).toBeLessThan(firstHookAfterStore)
    },
  )

  test.each(pages.filter((page) => page.requiresEffectGuard))(
    "$nameのeffectはshop roleとroomIdを最初にguardしdepsへ含める",
    ({ effectDependencies, relativePath }) => {
      const { body } = loadDefaultComponent(relativePath)
      const effect = effectCall(body)
      if (!effect) throw new Error(`Top-level useEffect not found: ${relativePath}`)
      const callback = effect.arguments[0]
      const dependencies = effect.arguments[1]
      if (!callback || (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback))) {
        throw new Error(`useEffect callback not found: ${relativePath}`)
      }
      if (!ts.isBlock(callback.body)) throw new Error(`useEffect block not found: ${relativePath}`)

      const [firstStatement] = callback.body.statements
      expect(firstStatement && guardReturns(firstStatement)).toBe(true)
      if (!firstStatement || !ts.isIfStatement(firstStatement)) return
      expect(guardNames(firstStatement.expression).sort()).toEqual(["isShopStaff", "roomId"])

      expect(dependencies && ts.isArrayLiteralExpression(dependencies)).toBe(true)
      if (!dependencies || !ts.isArrayLiteralExpression(dependencies)) return
      const dependencyNames = dependencies.elements
        .filter(ts.isIdentifier)
        .map((identifier) => identifier.text)
        .sort()
      expect(dependencyNames).toEqual(effectDependencies)
    },
  )

  test("point approvalsのloaderはroomIdだけで安定化する", () => {
    const { body } = loadDefaultComponent(
      "src/app/(shop)/shop/point-approvals/page.tsx",
    )
    const loadAllData = findVariable(body, "loadAllData")
    const initializer = loadAllData?.initializer

    expect(initializer && ts.isCallExpression(initializer)).toBe(true)
    if (!initializer || !ts.isCallExpression(initializer)) return
    expect(hookName(initializer.expression)).toBe("useCallback")
    const dependencies = initializer.arguments[1]
    expect(dependencies && ts.isArrayLiteralExpression(dependencies)).toBe(true)
    if (!dependencies || !ts.isArrayLiteralExpression(dependencies)) return
    expect(dependencies.elements.map((element) => element.getText())).toEqual(["roomId"])
  })
})
