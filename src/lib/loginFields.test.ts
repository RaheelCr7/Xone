// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LoginFeedback, PasswordField, TextField } from "@/components/LoginFields";
let container: HTMLDivElement; let root: Root;
beforeEach(() => { Object.assign(globalThis,{ IS_REACT_ACT_ENVIRONMENT: true }); container=document.createElement("div");document.body.append(container);root=createRoot(container); });
afterEach(async()=>{await act(async()=>root.unmount());container.remove();});
it("associates visible labels and help with correctly autocompleted fields", async()=>{
 await act(async()=>root.render(createElement(TextField,{label:"Username",name:"username",autoComplete:"username",required:true,hint:"Use your work username."})));
 const input=container.querySelector('input')!;
 expect(container.querySelector('label')?.htmlFor).toBe(input.id);
 expect(input.autocomplete).toBe("username"); expect(input.required).toBe(true);
 expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe("Use your work username.");
});
it("toggles password visibility without submitting or clearing the value",async()=>{
 await act(async()=>root.render(createElement(PasswordField,{label:"Password",name:"password",autoComplete:"current-password",required:true})));
 const input=container.querySelector('input')!; const toggle=container.querySelector('button')!;input.value="unchanged-value";
 expect(toggle.closest('label')).toBeNull(); expect(toggle.type).toBe("button");
 await act(async()=>toggle.click());expect(input.type).toBe("text");expect(input.value).toBe("unchanged-value");expect(toggle.getAttribute('aria-label')).toBe("Hide password");
 await act(async()=>toggle.click());expect(input.type).toBe("password");expect(toggle.getAttribute('aria-pressed')).toBe("false");
});
it("focuses the accessible error message after a failed sign in",async()=>{
 await act(async()=>root.render(createElement(LoginFeedback,{message:"Check your username and password."})));
 const alert=container.querySelector('[role="alert"]')!;expect(document.activeElement).toBe(alert);expect(alert.textContent).toContain("Check your username and password.");
});
