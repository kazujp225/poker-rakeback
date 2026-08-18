import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const REPO_ROOT = path.resolve(process.cwd());

const pages = {
  campaigns: {
    path: "src/app/(admin)/admin/campaigns/page.tsx",
    component: "AdminCampaignsPage",
    effectCount: 3,
  },
  exchangeRates: {
    path: "src/app/(admin)/admin/exchange-rates/page.tsx",
    component: "AdminExchangeRatesPage",
    effectCount: 1,
  },
  roomPointSettings: {
    path: "src/app/(admin)/admin/room-point-settings/page.tsx",
    component: "RoomPointSettingsPage",
    effectCount: 1,
  },
  promotions: {
    path: "src/app/(admin)/admin/promotions/page.tsx",
    component: "AdminPromotionsPage",
    effectCount: 0,
  },
} as const;

function parseSource(relativePath: string): ts.SourceFile {
  const absolutePath = path.join(REPO_ROOT, relativePath);
  return ts.createSourceFile(
    absolutePath,
    readFileSync(absolutePath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}

function descendants<T extends ts.Node>(
  root: ts.Node,
  predicate: (node: ts.Node) => node is T,
): T[] {
  const matches: T[] = [];
  const visit = (node: ts.Node) => {
    if (predicate(node)) matches.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return matches;
}

function componentBody(
  source: ts.SourceFile,
  componentName: string,
): ts.Block {
  const component = source.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === componentName,
  );
  expect(component, `${componentName} must be a function declaration`).toBeDefined();
  expect(component?.body, `${componentName} must have a body`).toBeDefined();
  return component!.body!;
}

function calledIdentifier(call: ts.CallExpression): string | undefined {
  return ts.isIdentifier(call.expression) ? call.expression.text : undefined;
}

function hookCalls(node: ts.Node): ts.CallExpression[] {
  return descendants(node, ts.isCallExpression).filter((call) =>
    /^use[A-Z0-9]/.test(calledIdentifier(call) ?? ""),
  );
}

function isNullReturn(statement: ts.Statement): boolean {
  if (ts.isReturnStatement(statement)) {
    return statement.expression?.kind === ts.SyntaxKind.NullKeyword;
  }
  return (
    ts.isBlock(statement) &&
    statement.statements.length === 1 &&
    isNullReturn(statement.statements[0])
  );
}

function roleReturnIndex(body: ts.Block): number {
  return body.statements.findIndex(
    (statement) =>
      ts.isIfStatement(statement) &&
      isNullReturn(statement.thenStatement) &&
      /(?:isAdmin|auth\.role)/.test(statement.expression.getText()),
  );
}

function isAdminDeclarationIndex(body: ts.Block): number {
  return body.statements.findIndex(
    (statement) =>
      ts.isVariableStatement(statement) &&
      statement.declarationList.declarations.some(
        (declaration) =>
          ts.isIdentifier(declaration.name) &&
          declaration.name.text === "isAdmin" &&
          declaration.initializer !== undefined &&
          /auth\.role/.test(declaration.initializer.getText()),
      ),
  );
}

function expectRoleReturnAfterFinalHook(
  relativePath: string,
  componentName: string,
) {
  const body = componentBody(parseSource(relativePath), componentName);
  const hookStatementIndexes = body.statements.flatMap((statement, index) =>
    hookCalls(statement).length > 0 ? [index] : [],
  );
  const roleIndex = roleReturnIndex(body);
  const adminIndex = isAdminDeclarationIndex(body);

  expect(hookStatementIndexes.length, "component must declare Hooks").toBeGreaterThan(0);
  expect(adminIndex, "isAdmin must be derived from the MockStore role").toBeGreaterThanOrEqual(0);
  expect(roleIndex, "component must preserve the non-admin null render").toBeGreaterThan(
    adminIndex,
  );
  expect(roleIndex, "role return must execute after the component's final Hook").toBeGreaterThan(
    Math.max(...hookStatementIndexes),
  );
}

function topLevelEffects(body: ts.Block): ts.CallExpression[] {
  return body.statements.flatMap((statement) => {
    if (!ts.isExpressionStatement(statement)) return [];
    const expression = statement.expression;
    if (!ts.isCallExpression(expression)) return [];
    return calledIdentifier(expression) === "useEffect" ? [expression] : [];
  });
}

function isNonAdminGuard(statement: ts.Statement): boolean {
  if (!ts.isIfStatement(statement)) return false;
  const condition = statement.expression;
  return (
    ts.isPrefixUnaryExpression(condition) &&
    condition.operator === ts.SyntaxKind.ExclamationToken &&
    ts.isIdentifier(condition.operand) &&
    condition.operand.text === "isAdmin" &&
    (ts.isReturnStatement(statement.thenStatement)
      ? statement.thenStatement.expression === undefined
      : ts.isBlock(statement.thenStatement) &&
        statement.thenStatement.statements.length === 1 &&
        ts.isReturnStatement(statement.thenStatement.statements[0]) &&
        statement.thenStatement.statements[0].expression === undefined)
  );
}

function dependencyNames(effect: ts.CallExpression): string[] {
  const dependencies = effect.arguments[1];
  if (!dependencies || !ts.isArrayLiteralExpression(dependencies)) return [];
  return dependencies.elements.map((element) => element.getText());
}

function expectGuardedEffects(
  relativePath: string,
  componentName: string,
  expectedCount: number,
  requiredStableDependencies: string[] = [],
) {
  const body = componentBody(parseSource(relativePath), componentName);
  const effects = topLevelEffects(body);

  expect(effects, "all page effects must be accounted for").toHaveLength(expectedCount);
  for (const effect of effects) {
    const callback = effect.arguments[0];
    expect(
      callback &&
        (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) &&
        ts.isBlock(callback.body),
      "effect callback must use a block body",
    ).toBe(true);
    if (
      !callback ||
      (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) ||
      !ts.isBlock(callback.body)
    ) {
      continue;
    }

    expect(
      callback.body.statements[0] &&
        isNonAdminGuard(callback.body.statements[0]),
      "effect must return before work when MockStore is non-admin",
    ).toBe(true);
    expect(dependencyNames(effect), "effect dependencies must track isAdmin").toContain(
      "isAdmin",
    );
  }

  const allDependencies = effects.flatMap(dependencyNames);
  for (const dependency of requiredStableDependencies) {
    expect(
      allDependencies,
      `effect dependencies must track stable callback ${dependency}`,
    ).toContain(dependency);
  }
}

test("TC-ADM-HOOK-01-A: campaigns role return appears after its final Hook", () => {
  expectRoleReturnAfterFinalHook(pages.campaigns.path, pages.campaigns.component);
});

test("TC-ADM-HOOK-01-B: campaigns effects stop before admin data synchronization", () => {
  expectGuardedEffects(
    pages.campaigns.path,
    pages.campaigns.component,
    pages.campaigns.effectCount,
  );
});

test("TC-ADM-HOOK-02-A: exchange rates role return appears after its final Hook", () => {
  expectRoleReturnAfterFinalHook(
    pages.exchangeRates.path,
    pages.exchangeRates.component,
  );
});

test("TC-ADM-HOOK-02-B: exchange rates effect stops before its admin data load", () => {
  expectGuardedEffects(
    pages.exchangeRates.path,
    pages.exchangeRates.component,
    pages.exchangeRates.effectCount,
  );
});

test("TC-ADM-HOOK-03-A: room point settings role return appears after its final Hook", () => {
  expectRoleReturnAfterFinalHook(
    pages.roomPointSettings.path,
    pages.roomPointSettings.component,
  );
});

test("TC-ADM-HOOK-03-B: room point settings effect stops before its admin data load", () => {
  expectGuardedEffects(
    pages.roomPointSettings.path,
    pages.roomPointSettings.component,
    pages.roomPointSettings.effectCount,
    ["loadData"],
  );
});

test("TC-ADM-HOOK-04-A: promotions role return appears after its final Hook", () => {
  expectRoleReturnAfterFinalHook(pages.promotions.path, pages.promotions.component);
});

test("TC-ADM-HOOK-04-B: promotions has no Hook after the role return or admin data fetch", () => {
  const source = parseSource(pages.promotions.path);
  const body = componentBody(source, pages.promotions.component);
  const roleIndex = roleReturnIndex(body);

  expect(roleIndex).toBeGreaterThanOrEqual(0);
  expect(
    body.statements.slice(roleIndex + 1).flatMap(hookCalls),
    "promotions must not declare a Hook after the role return",
  ).toHaveLength(0);
  expect(topLevelEffects(body), "promotions has no admin data effect to guard").toHaveLength(0);
  expect(
    source.statements.filter(
      (statement): statement is ts.ImportDeclaration =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text.startsWith("@/lib/actions/"),
    ),
    "promotions must not add an admin Action data source",
  ).toHaveLength(0);
});
