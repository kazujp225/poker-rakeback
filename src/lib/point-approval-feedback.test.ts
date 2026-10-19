import { readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import { describe, expect, test } from "vitest"

type HandlerContract = {
  name: string
  resultName: string
  countName: "approvedCount" | "rejectedCount"
  positiveVariant: "success" | "info"
  mustReportCount: boolean
}

function loadComponent(relativePath: string) {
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
  return { sourceFile, body: component.body }
}

function findHandler(body: ts.Block, name: string): ts.FunctionDeclaration {
  const handler = body.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === name,
  )
  if (!handler?.body) throw new Error(`Handler not found: ${name}`)
  return handler
}

function propertyPath(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) return expression.text
  if (!ts.isPropertyAccessExpression(expression)) return undefined
  const parent = propertyPath(expression.expression)
  return parent ? `${parent}.${expression.name.text}` : undefined
}

function containsPositiveCountGuard(
  node: ts.Node,
  resultName: string,
  countName: string,
): boolean {
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.GreaterThanToken &&
    propertyPath(node.left) === `${resultName}.data.${countName}` &&
    ts.isNumericLiteral(node.right) &&
    node.right.text === "0"
  ) {
    return true
  }
  let found = false
  ts.forEachChild(node, (child) => {
    if (!found && containsPositiveCountGuard(child, resultName, countName)) found = true
  })
  return found
}

function findPositiveIf(
  body: ts.Block,
  resultName: string,
  countName: string,
): ts.IfStatement | undefined {
  let found: ts.IfStatement | undefined
  const visit = (node: ts.Node) => {
    if (
      !found &&
      ts.isIfStatement(node) &&
      containsPositiveCountGuard(node.expression, resultName, countName)
    ) {
      found = node
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(body)
  return found
}

function collectToastCalls(node: ts.Node): ts.CallExpression[] {
  const calls: ts.CallExpression[] = []
  const visit = (candidate: ts.Node) => {
    if (
      ts.isCallExpression(candidate) &&
      ts.isIdentifier(candidate.expression) &&
      candidate.expression.text === "toast"
    ) {
      calls.push(candidate)
    }
    ts.forEachChild(candidate, visit)
  }
  visit(node)
  return calls
}

function isString(expression: ts.Expression | undefined, value: string): boolean {
  return Boolean(expression && ts.isStringLiteral(expression) && expression.text === value)
}

function expressionContainsPath(node: ts.Node, wanted: string): boolean {
  if (ts.isExpression(node) && propertyPath(node) === wanted) return true
  let found = false
  ts.forEachChild(node, (child) => {
    if (!found && expressionContainsPath(child, wanted)) found = true
  })
  return found
}

function assertHandlerContract(
  body: ts.Block,
  contract: HandlerContract,
) {
  const handler = findHandler(body, contract.name)
  const positiveIf = findPositiveIf(handler.body!, contract.resultName, contract.countName)
  expect(positiveIf, `${contract.name}: actual count > 0 guard`).toBeDefined()
  if (!positiveIf) return

  const positiveToasts = collectToastCalls(positiveIf.thenStatement)
  expect(
    positiveToasts.some((call) => isString(call.arguments[1], contract.positiveVariant)),
    `${contract.name}: positive toast variant`,
  ).toBe(true)
  if (contract.mustReportCount) {
    expect(
      positiveToasts.some((call) =>
        Boolean(
          call.arguments[0] &&
          expressionContainsPath(
            call.arguments[0],
            `${contract.resultName}.data.${contract.countName}`,
          ),
        ),
      ),
      `${contract.name}: reports actual count`,
    ).toBe(true)
  }

  expect(positiveIf.elseStatement, `${contract.name}: zero-count branch`).toBeDefined()
  if (!positiveIf.elseStatement) return
  const zeroToasts = collectToastCalls(positiveIf.elseStatement)
  expect(
    zeroToasts.some(
      (call) =>
        isString(call.arguments[0], "すでに処理済みです") &&
        isString(call.arguments[1], "danger"),
    ),
    `${contract.name}: zero-count danger toast`,
  ).toBe(true)
}

describe("point approval feedback contracts", () => {
  test("shop handlersは実更新件数だけを成功表示し0件をdangerにする", () => {
    const { body } = loadComponent("src/app/(shop)/shop/point-approvals/page.tsx")

    assertHandlerContract(body, {
      name: "runApprove",
      resultName: "res",
      countName: "approvedCount",
      positiveVariant: "success",
      mustReportCount: true,
    })
    assertHandlerContract(body, {
      name: "runReject",
      resultName: "res",
      countName: "rejectedCount",
      positiveVariant: "info",
      mustReportCount: true,
    })

    for (const name of ["runApprove", "runReject"]) {
      const handler = findHandler(body, name)
      const successToasts = collectToastCalls(handler.body!).filter((call) =>
        isString(call.arguments[1], "success") || isString(call.arguments[1], "info"),
      )
      expect(
        successToasts.some((call) =>
          Boolean(call.arguments[0] && expressionContainsPath(call.arguments[0], "ids.size")),
        ),
        `${name}: requested count must not be reported as success`,
      ).toBe(false)
    }
  })

  test("adminの承認・却下handlersも実更新件数をguardし0件を成功表示しない", () => {
    const { body } = loadComponent("src/app/(admin)/admin/point-approvals/page.tsx")

    // 一括・個別の承認は共通の handleApprove に任せる（部分失敗があるため一覧は必ず読み直す）。
    for (const name of ["handleBulkApprove", "handleSingleApprove"]) {
      const calls: string[] = []
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) calls.push(node.expression.text)
        ts.forEachChild(node, visit)
      }
      visit(findHandler(body, name).body!)
      expect(calls, `${name}: delegates to handleApprove`).toContain("handleApprove")
    }

    const approve = findHandler(body, "handleApprove").body!
    let positiveIf: ts.IfStatement | undefined
    const findGuard = (node: ts.Node) => {
      if (
        !positiveIf &&
        ts.isIfStatement(node) &&
        ts.isBinaryExpression(node.expression) &&
        node.expression.operatorToken.kind === ts.SyntaxKind.GreaterThanToken &&
        propertyPath(node.expression.left) === "result.approvedCount"
      ) {
        positiveIf = node
        return
      }
      ts.forEachChild(node, findGuard)
    }
    findGuard(approve)
    expect(positiveIf, "handleApprove: actual count > 0 guard").toBeDefined()
    const positiveToasts = collectToastCalls(positiveIf!.thenStatement)
    expect(
      positiveToasts.some(
        (call) =>
          isString(call.arguments[1], "success") &&
          Boolean(call.arguments[0] && expressionContainsPath(call.arguments[0], "result.approvedCount")),
      ),
      "handleApprove: reports actual count",
    ).toBe(true)
    expect(
      collectToastCalls(approve).some(
        (call) => isString(call.arguments[0], "すでに処理済みです") && isString(call.arguments[1], "danger"),
      ),
      "handleApprove: zero-count danger toast",
    ).toBe(true)
    expect(
      collectToastCalls(approve).some(
        (call) => Boolean(call.arguments[0] && expressionContainsPath(call.arguments[0], "targets.length")),
      ),
      "handleApprove: requested count must not be reported",
    ).toBe(false)

    assertHandlerContract(body, {
      name: "handleRejectSubmit",
      resultName: "result",
      countName: "rejectedCount",
      positiveVariant: "info",
      mustReportCount: false,
    })
  })
})
