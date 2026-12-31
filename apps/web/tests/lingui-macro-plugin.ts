import { transformSync } from "@babel/core";
import macro from "@lingui/babel-plugin-lingui-macro";
import { plugin } from "bun";

plugin({
  name: "lingui-macro",
  setup(build) {
    build.onLoad({ filter: /\/src\/.*\.tsx?$/ }, async ({ path }) => {
      const source = await Bun.file(path).text();
      const loader = path.endsWith(".tsx") ? "tsx" : "ts";
      if (!source.includes('/macro"')) return { contents: source, loader };
      const result = transformSync(source, {
        filename: path,
        babelrc: false,
        configFile: false,
        parserOpts: { plugins: ["typescript", "jsx"] },
        plugins: [macro],
      });
      return { contents: result?.code ?? source, loader };
    });
  },
});
